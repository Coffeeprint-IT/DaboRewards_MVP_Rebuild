-- =============================================================
-- Migration 053: Decimal token support + QR reward reset + claim_qr hardening
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Changes:
--
-- A. Convert all token columns to NUMERIC(10,2) for exact decimal support
--    (tier multipliers produce 1.5, 2.0, 3.0 tokens — no rounding).
--
-- B. Update _credit_wallet to accept NUMERIC amounts.
--
-- C. Reset all qr_merchant_mapping to token_reward=1, stamp_reward=1
--    (MVP standard — multiplier is applied on top).
--
-- D. Replace claim_qr:
--    - DROP required before re-CREATE because return type changes (integer→numeric)
--    - No CEIL — preserves exact decimal (1.0 × 1.5 = 1.5 tokens)
--    - 'unauthorized' returns result code, not RAISE EXCEPTION
--    - Upserts missing public.users row (prevents FK violation on wallet insert)
--    - Wraps _credit_wallet in exception handler → returns 'wallet_error' code
--      instead of propagating exception to client ("Claim Failed")
--    - tokens_earned return column is NUMERIC so client sees exact value
-- =============================================================

-- ── A. Convert token columns to NUMERIC(10,2) ─────────────────────────────────
ALTER TABLE public.wallet
  ALTER COLUMN tokens TYPE numeric(10,2) USING tokens::numeric(10,2);

ALTER TABLE public.claim_history
  ALTER COLUMN tokens_earned     TYPE numeric(10,2) USING tokens_earned::numeric(10,2),
  ALTER COLUMN base_token_reward TYPE numeric(10,2) USING base_token_reward::numeric(10,2);

ALTER TABLE public.qr_merchant_mapping
  ALTER COLUMN token_reward TYPE numeric(10,2) USING token_reward::numeric(10,2);

ALTER TABLE public.scan_history
  ALTER COLUMN token_reward TYPE numeric(10,2) USING token_reward::numeric(10,2);

-- ── B. Update _credit_wallet to accept NUMERIC ────────────────────────────────
CREATE OR REPLACE FUNCTION public._credit_wallet(
  p_user_id     uuid,
  p_reward_type text,
  p_amount      numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.wallet
  SET
    points  = points  + CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  + CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets + CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END,
    stamps  = stamps  + CASE WHEN p_reward_type = 'stamps'  THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;
END;
$$;

-- ── C. Reset QR merchant mappings to 1 token, 1 stamp ─────────────────────────
UPDATE public.qr_merchant_mapping
SET token_reward = 1.0,
    stamp_reward = 1;

-- ── D. Replace claim_qr (DROP required — return type changes integer→numeric) ──
-- PostgreSQL forbids CREATE OR REPLACE when return column types change.
DROP FUNCTION IF EXISTS public.claim_qr(uuid, text, text);

CREATE FUNCTION public.claim_qr(
  p_user_id uuid,
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  tokens_earned      numeric,   -- NUMERIC: returns exact decimal (e.g. 1.5)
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
  -- Return error code instead of throwing — client always gets a readable result
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN QUERY SELECT 'unauthorized'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Ensure public.users row exists (prevents FK violation when inserting wallet)
  INSERT INTO public.users (id, full_name, phone, referral_code)
  VALUES (p_user_id, 'User', '', substr(md5(p_user_id::text), 1, 8))
  ON CONFLICT (id) DO NOTHING;

  -- Ensure wallet row exists
  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Lock QR master row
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

  -- Lock security row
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

  -- PIN correct
  UPDATE public.qr_security
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- Merchant/campaign binding
  SELECT merchant_id, location_id, campaign_id,
         COALESCE(token_reward, 1.0) AS token_reward
  INTO v_mapping
  FROM public.qr_merchant_mapping WHERE qr_code = p_qr_code;

  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_location_id := v_mapping.location_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
  END IF;

  -- Exact decimal multiplication — no rounding
  -- Scout (1.5×) × 1 base = 1.5 tokens
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := GREATEST(0.1::numeric, v_base_tokens * v_multiplier);

  -- Mark QR used
  UPDATE public.qr_master
  SET is_used = TRUE, used_by = p_user_id, used_at = now()
  WHERE id = v_qr.id;

  -- Credit wallet — if this fails, un-mark the QR and return wallet_error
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

  -- Sync users.total_stamps + tier (non-fatal)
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

  -- Claim history (non-fatal)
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
      jsonb_build_object('qr_code', p_qr_code, 'tokens_earned', v_final_tokens,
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
