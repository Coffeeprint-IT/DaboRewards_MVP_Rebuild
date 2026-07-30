-- =============================================================
-- Migration 058: Fix claim_qr — column location_id does not exist
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause:
--   claim_qr contains:
--     SELECT merchant_id, location_id, campaign_id, ...
--     FROM public.qr_merchant_mapping
--     WHERE qr_code = p_qr_code;
--
--   qr_merchant_mapping columns (verified from live DB):
--     id, qr_code, merchant_id, campaign_id, token_reward,
--     stamp_reward, status, imported_at, imported_by
--
--   There is NO location_id column in qr_merchant_mapping.
--   PostgreSQL throws: "column location_id does not exist"
--   This SELECT is NOT inside a BEGIN/EXCEPTION handler, so the
--   exception propagates directly to the client → "Claim Failed".
--
--   The location_id field in claim_history IS correct — it records
--   which outlet the scan happened at. For MVP this is always NULL
--   (we do not track per-outlet QR usage at the claim level).
--   The column remains in claim_history; we simply pass NULL for it.
--
-- Fix:
--   Remove `location_id` from the SELECT on qr_merchant_mapping.
--   Remove `v_location_id := v_mapping.location_id` (field doesn't exist).
--   v_location_id is initialized to NULL in DECLARE and stays NULL —
--   which is the correct value to store in claim_history for MVP.
--
-- No schema changes needed — this is a function body fix only.
-- =============================================================

-- DROP required because the return type changed in migration 053
-- (tokens_earned numeric instead of integer). CREATE OR REPLACE
-- would fail for signatures that were originally created with CREATE.
DROP FUNCTION IF EXISTS public.claim_qr(uuid, text, text);

CREATE FUNCTION public.claim_qr(
  p_user_id uuid,
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  tokens_earned      numeric,
  stamps_earned      integer,
  locked_until       timestamptz,
  attempts_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_qr              RECORD;
  v_sec             RECORD;
  v_mapping         RECORD;
  v_multiplier      numeric;
  v_base_tokens     numeric  := 1.0;
  v_final_tokens    numeric;
  v_merchant_id     uuid     := NULL;
  v_location_id     uuid     := NULL;   -- always NULL: no per-outlet QR tracking in MVP
  v_campaign_id     uuid     := NULL;
  v_max_attempts    integer;
  v_lockout_mins    integer;
  v_new_count       integer;
  v_new_stamps      integer;
  v_new_tier        text;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN QUERY SELECT 'unauthorized'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Upsert public.users row (prevents FK violation on wallet insert)
  INSERT INTO public.users (id, full_name, phone, role, referral_code)
  VALUES (p_user_id, 'User', '', 'consumer', substr(md5(p_user_id::text), 1, 8))
  ON CONFLICT (id) DO NOTHING;

  -- Ensure wallet row exists
  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr
  FROM public.qr_master WHERE code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::numeric, NULL::integer, v_sec.lu, 0::integer;
    RETURN;
  END IF;

  IF v_sec.pin <> p_pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;
    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count,
          locked_until = now() + (v_lockout_mins || ' minutes')::interval,
          last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'pin_locked'::text, NULL::numeric, NULL::integer,
                          (now() + (v_lockout_mins || ' minutes')::interval), 0::integer;
    ELSE
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::numeric, NULL::integer,
                          NULL::timestamptz, (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  UPDATE public.qr_security
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- Resolve merchant/campaign binding.
  -- NOTE: qr_merchant_mapping has NO location_id column — do NOT select it.
  -- v_location_id stays NULL (initialized in DECLARE).
  SELECT merchant_id, campaign_id,
         COALESCE(token_reward, 1.0) AS token_reward
  INTO v_mapping
  FROM public.qr_merchant_mapping
  WHERE qr_code = p_qr_code;

  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
  END IF;

  -- Exact decimal multiplication — no rounding
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := GREATEST(0.1::numeric, v_base_tokens * v_multiplier);

  UPDATE public.qr_master
  SET is_used = TRUE, used_by = p_user_id, used_at = now()
  WHERE id = v_qr.id;

  BEGIN
    PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
    PERFORM public._credit_wallet(p_user_id, 'stamps', 1::numeric);
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.qr_master
    SET is_used = FALSE, used_by = NULL, used_at = NULL
    WHERE id = v_qr.id;
    RETURN QUERY SELECT 'wallet_error'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END;

  -- Sync users.total_stamps + tier from tiers table (non-fatal)
  BEGIN
    SELECT total_stamps + 1 INTO v_new_stamps FROM public.users WHERE id = p_user_id;
    IF FOUND THEN
      SELECT t.slug INTO v_new_tier FROM public.tiers t
      WHERE t.min_stamps <= v_new_stamps ORDER BY t.min_stamps DESC LIMIT 1;
      UPDATE public.users
      SET total_stamps = v_new_stamps, tier = COALESCE(v_new_tier, 'rookie')
      WHERE id = p_user_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Record claim history (non-fatal — v_location_id is NULL which is valid)
  BEGIN
    INSERT INTO public.claim_history (
      user_id, qr_id, merchant_id, location_id, campaign_id,
      tokens_earned, stamps_earned, tier_multiplier, base_token_reward
    ) VALUES (
      p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
      v_final_tokens, 1, v_multiplier, v_base_tokens
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('qr_claim', p_user_id,
      jsonb_build_object('qr_code', p_qr_code,
                         'tokens_earned', v_final_tokens,
                         'multiplier', v_multiplier));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Mission progress (non-fatal)
  BEGIN PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'claimed'::text, v_final_tokens, 1::integer,
                      NULL::timestamptz, NULL::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) TO authenticated;
