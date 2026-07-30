-- =============================================================
-- Migration 037: Fix claim_qr locked_until variable conflict
-- Branch: feature/consumer-demo-env
-- Ported from: origin/testing migration 033
-- =============================================================
-- Root cause:
--   claim_qr RETURNS TABLE declares locked_until (timestamptz) as an OUT
--   variable.  Inside the function body:
--     UPDATE public.qr_security SET locked_until = ...
--   Without #variable_conflict use_column, Postgres cannot determine whether
--   locked_until refers to the qr_security column or the PL/pgSQL OUT variable.
--   This raises: "column reference 'locked_until' is ambiguous" — causing the
--   entire claim to fail with an unhandled exception → "Claim Failed" on client.
--
-- Fix: Add #variable_conflict use_column pragma.  Also add non-fatal exception
--      wrappers around analytics + mission progress INSERTs, matching the
--      pattern used in spin_wheel (migration 036).
-- =============================================================

CREATE OR REPLACE FUNCTION public.claim_qr(
  p_user_id uuid,
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  tokens_earned      integer,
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
  v_base_tokens     integer := 1;
  v_final_tokens    integer;
  v_merchant_id     uuid    := NULL;
  v_location_id     uuid    := NULL;
  v_campaign_id     uuid    := NULL;
  v_max_attempts    integer;
  v_lockout_mins    integer;
  v_new_count       integer;
BEGIN
  -- Caller must be the user they are claiming for
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Lock the QR master row to prevent concurrent claims
  SELECT id, is_used INTO v_qr
  FROM public.qr_master
  WHERE code = p_qr_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer,
      NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::integer, NULL::integer,
      NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Lock and fetch security row
  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security
  WHERE qr_code = p_qr_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer,
      NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Check lockout
  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT
      'pin_locked'::text,
      NULL::integer,
      NULL::integer,
      v_sec.lu,
      0::integer;
    RETURN;
  END IF;

  -- Validate PIN
  IF v_sec.pin <> p_pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;

    IF v_new_count >= v_max_attempts THEN
      -- Lock out the QR code
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        locked_until         = now() + (v_lockout_mins || ' minutes')::interval,
        last_attempt_at      = now()
      WHERE qr_code = p_qr_code;

      RETURN QUERY SELECT
        'pin_locked'::text,
        NULL::integer,
        NULL::integer,
        (now() + (v_lockout_mins || ' minutes')::interval),
        0::integer;
    ELSE
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now()
      WHERE qr_code = p_qr_code;

      RETURN QUERY SELECT
        'invalid_pin'::text,
        NULL::integer,
        NULL::integer,
        NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  -- PIN valid — reset failed attempts
  UPDATE public.qr_security
  SET
    failed_attempt_count = 0,
    locked_until         = NULL,
    last_attempt_at      = now()
  WHERE qr_code = p_qr_code;

  -- Lookup merchant/campaign binding
  SELECT merchant_id, location_id, campaign_id,
         COALESCE(token_reward, 1) AS token_reward
  INTO v_mapping
  FROM public.qr_merchant_mapping
  WHERE qr_code = p_qr_code;

  IF FOUND THEN
    v_merchant_id  := v_mapping.merchant_id;
    v_location_id  := v_mapping.location_id;
    v_campaign_id  := v_mapping.campaign_id;
    v_base_tokens  := v_mapping.token_reward;
  END IF;

  -- Apply tier multiplier
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := GREATEST(1, floor(v_base_tokens * v_multiplier)::integer);

  -- Mark QR as used
  UPDATE public.qr_master
  SET is_used = TRUE, used_by = p_user_id, used_at = now()
  WHERE id = v_qr.id;

  -- Credit wallet: tokens + 1 stamp
  PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
  PERFORM public._credit_wallet(p_user_id, 'stamps', 1);

  -- Increment lifetime stamp counters on users table
  UPDATE public.users
  SET
    total_stamps = total_stamps + 1,
    tier = CASE
      WHEN total_stamps + 1 >= 100 THEN 'elite'
      WHEN total_stamps + 1 >= 30  THEN 'captain'
      WHEN total_stamps + 1 >= 10  THEN 'scout'
      ELSE 'rookie'
    END
  WHERE id = p_user_id;

  -- Record claim history
  BEGIN
    INSERT INTO public.claim_history (
      user_id, qr_id, merchant_id, location_id, campaign_id,
      tokens_earned, stamps_earned, tier_multiplier, base_token_reward
    )
    VALUES (
      p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
      v_final_tokens, 1, v_multiplier, v_base_tokens
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'qr_claim',
      p_user_id,
      jsonb_build_object(
        'qr_code',       p_qr_code,
        'merchant_id',   v_merchant_id,
        'campaign_id',   v_campaign_id,
        'tokens_earned', v_final_tokens,
        'multiplier',    v_multiplier
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Advance mission progress (non-fatal)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT
    'claimed'::text,
    v_final_tokens,
    1::integer,
    NULL::timestamptz,
    NULL::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) TO authenticated;
