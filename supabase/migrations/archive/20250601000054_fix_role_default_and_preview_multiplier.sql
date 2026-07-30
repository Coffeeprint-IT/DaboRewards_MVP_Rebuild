-- =============================================================
-- Migration 054: Fix role DEFAULT + claim_qr safety INSERT + preview multiplier
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Issues fixed:
--
-- A. users.role column_default is NULL in live DB (DEFAULT 'consumer' was lost
--    at some point). Migration 053 added a safety-net INSERT into public.users
--    inside claim_qr but omitted 'role'. Since role has no DEFAULT and is NOT
--    NULL, every new-user QR claim throws:
--      "null value in column 'role' of relation 'users' violates not-null constraint"
--    Fix: (1) restore DEFAULT 'consumer' on the column,
--         (2) update claim_qr INSERT to explicitly set role = 'consumer'.
--
-- B. preview_qr_with_pin returns only the base token_reward from
--    qr_merchant_mapping (e.g., 1.0). It never applies the tier multiplier.
--    Scout users see "+1 Token" in preview but get "+1.5 Tokens" after claim.
--    Fix: add optional p_user_id uuid parameter; when provided, apply
--    get_tier_multiplier and return actual_token_reward alongside base.
-- =============================================================

-- ── A. Restore DEFAULT 'consumer' on users.role ───────────────────────────────
ALTER TABLE public.users
  ALTER COLUMN role SET DEFAULT 'consumer';

-- ── A2. Update claim_qr to include role in the safety INSERT ─────────────────
-- No DROP needed — only the function body changes (return type unchanged).
CREATE OR REPLACE FUNCTION public.claim_qr(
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
  v_location_id     uuid     := NULL;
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

  -- Safety-net: ensure public.users row exists.
  -- Registered users always have one; this catches edge cases where the
  -- auth trigger fired but the users row was never created.
  -- role must be explicitly set — column has NO DEFAULT in some deployments.
  INSERT INTO public.users (id, full_name, phone, role, referral_code)
  VALUES (
    p_user_id,
    'User',
    '',
    'consumer',
    substr(md5(p_user_id::text), 1, 8)
  )
  ON CONFLICT (id) DO NOTHING;

  -- Ensure wallet row exists
  INSERT INTO public.wallet (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr
  FROM public.qr_master WHERE code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::numeric, NULL::integer,
                        v_sec.lu, 0::integer;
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

  SELECT merchant_id, location_id, campaign_id,
         COALESCE(token_reward, 1.0) AS token_reward
  INTO v_mapping FROM public.qr_merchant_mapping WHERE qr_code = p_qr_code;

  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_location_id := v_mapping.location_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
  END IF;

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

  BEGIN
    SELECT total_stamps + 1 INTO v_new_stamps FROM public.users WHERE id = p_user_id;
    IF FOUND THEN
      SELECT t.slug INTO v_new_tier FROM public.tiers t
      WHERE t.min_stamps <= v_new_stamps ORDER BY t.min_stamps DESC LIMIT 1;
      UPDATE public.users SET total_stamps = v_new_stamps,
                              tier = COALESCE(v_new_tier, 'rookie')
      WHERE id = p_user_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    INSERT INTO public.claim_history (
      user_id, qr_id, merchant_id, location_id, campaign_id,
      tokens_earned, stamps_earned, tier_multiplier, base_token_reward
    ) VALUES (
      p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
      v_final_tokens, 1, v_multiplier, v_base_tokens
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('qr_claim', p_user_id,
      jsonb_build_object('qr_code', p_qr_code,
                         'tokens_earned', v_final_tokens,
                         'multiplier', v_multiplier));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'claimed'::text, v_final_tokens, 1::integer,
                      NULL::timestamptz, NULL::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) TO authenticated;

-- ── B. Update preview_qr_with_pin to apply tier multiplier ───────────────────
-- Add optional p_user_id; when supplied, return actual_token_reward = base × multiplier.
-- The function is callable without p_user_id (anonymous preview still works).
-- NOTE: return column 'actual_token_reward' is NEW — frontend must read it.
-- Existing callers that ignore the new column continue to work unchanged.

-- Must DROP first because we're adding a new OUT column (return type change)
DROP FUNCTION IF EXISTS public.preview_qr_with_pin(text, text);

CREATE FUNCTION public.preview_qr_with_pin(
  p_qr_code   text,
  p_pin       text,
  p_user_id   uuid DEFAULT NULL
)
RETURNS TABLE (
  result               text,
  locked_until         timestamptz,
  attempts_remaining   integer,
  token_reward         numeric,      -- base reward from qr_merchant_mapping
  actual_token_reward  numeric,      -- token_reward × tier multiplier (= what claim will credit)
  stamp_reward         integer,
  merchant_id          uuid,
  merchant_name        text,
  campaign_id          uuid,
  campaign_title       text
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
  v_campaign        RECORD;
  v_merchant        RECORD;
  v_new_count       integer;
  v_max_attempts    integer;
  v_lockout_mins    integer;
  v_base_tokens     numeric := 1.0;
  v_multiplier      numeric := 1.0;
BEGIN
  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr
  FROM public.qr_master WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer, NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer, NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer, NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, v_sec.lu, 0::integer,
      NULL::numeric, NULL::numeric, NULL::integer, NULL::uuid, NULL::text, NULL::uuid, NULL::text;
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
      RETURN QUERY SELECT 'pin_locked'::text,
        (now() + (v_lockout_mins || ' minutes')::interval), 0::integer,
        NULL::numeric, NULL::numeric, NULL::integer, NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    ELSE
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer,
        NULL::numeric, NULL::numeric, NULL::integer, NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    END IF;
    RETURN;
  END IF;

  -- PIN correct — reset failed attempts
  UPDATE public.qr_security
  SET failed_attempt_count = 0, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- Resolve merchant/campaign binding
  SELECT m.token_reward, m.merchant_id, m.campaign_id,
         mer.name AS merchant_name
  INTO v_mapping
  FROM public.qr_merchant_mapping m
  LEFT JOIN public.merchants mer ON mer.id = m.merchant_id
  WHERE m.qr_code = p_qr_code;

  IF FOUND THEN
    v_base_tokens := COALESCE(v_mapping.token_reward, 1.0);
  END IF;

  -- Apply tier multiplier when caller is authenticated
  IF p_user_id IS NOT NULL THEN
    -- Only apply if caller matches session (security check)
    IF p_user_id = auth.uid() OR auth.uid() IS NULL THEN
      v_multiplier := public.get_tier_multiplier(p_user_id);
    END IF;
  END IF;

  -- Resolve campaign title
  IF FOUND AND v_mapping.campaign_id IS NOT NULL THEN
    SELECT title INTO v_campaign FROM public.campaigns WHERE id = v_mapping.campaign_id;
  END IF;

  RETURN QUERY SELECT
    'valid'::text,
    NULL::timestamptz,
    NULL::integer,
    v_base_tokens,
    GREATEST(0.1::numeric, v_base_tokens * v_multiplier),  -- actual_token_reward
    1::integer,
    (CASE WHEN FOUND THEN v_mapping.merchant_id ELSE NULL END)::uuid,
    (CASE WHEN FOUND THEN v_mapping.merchant_name ELSE NULL END)::text,
    (CASE WHEN FOUND THEN v_mapping.campaign_id ELSE NULL END)::uuid,
    (CASE WHEN v_campaign IS NOT NULL THEN v_campaign.title ELSE NULL END)::text;
END;
$$;

-- Public read — no auth required for anonymous QR preview
GRANT EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text, uuid) TO authenticated;
