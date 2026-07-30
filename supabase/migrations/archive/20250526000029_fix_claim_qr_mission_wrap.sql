-- =============================================================
-- Fix claim_qr: wrap increment_mission_progress in BEGIN/EXCEPTION
-- so that mission errors never block a successful QR claim.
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

  -- Re-check used status under lock (race condition guard)
  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::integer, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Load security row
  SELECT id, pin, failed_attempt_count, locked_until INTO v_sec
  FROM public.qr_security
  WHERE qr_code = p_qr_code;

  -- Check lockout
  IF v_sec.locked_until IS NOT NULL AND v_sec.locked_until > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::integer, NULL::integer,
                        v_sec.locked_until, 0::integer;
    RETURN;
  END IF;

  -- Validate PIN
  IF p_pin <> v_sec.pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;

    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now(),
        locked_until         = now() + (v_lockout_mins || ' minutes')::interval
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'pin_locked'::text, NULL::integer, NULL::integer,
        (now() + (v_lockout_mins || ' minutes')::interval)::timestamptz,
        0::integer;
    ELSE
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now()
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'invalid_pin'::text, NULL::integer, NULL::integer,
        NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  -- PIN correct — clear lockout
  UPDATE public.qr_security
  SET locked_until = NULL, failed_attempt_count = 0
  WHERE id = v_sec.id;

  -- Resolve merchant mapping (if any)
  SELECT token_reward, merchant_id, campaign_id
  INTO v_mapping
  FROM public.qr_merchant_mapping
  WHERE qr_code = p_qr_code AND status = 'active';

  IF FOUND THEN
    v_base_tokens  := v_mapping.token_reward;
    v_merchant_id  := v_mapping.merchant_id;
    v_campaign_id  := v_mapping.campaign_id;
  END IF;

  -- Apply tier multiplier (always 1.0 in MVP)
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := floor(v_base_tokens * v_multiplier)::integer;

  -- ---- Atomic state changes ----

  -- Mark QR as used
  UPDATE public.qr_master
  SET is_used = TRUE, used_by = p_user_id, used_at = now()
  WHERE id = v_qr.id;

  -- Credit wallet (tokens + 1 stamp)
  UPDATE public.wallet
  SET
    tokens = tokens + v_final_tokens,
    stamps = stamps + 1
  WHERE user_id = p_user_id;

  -- Increment user's lifetime stamp counter
  UPDATE public.users
  SET total_stamps = total_stamps + 1
  WHERE id = p_user_id;

  -- Record claim history
  INSERT INTO public.claim_history (
    user_id, qr_id, merchant_id, location_id, campaign_id,
    tokens_earned, stamps_earned, tier_multiplier
  )
  VALUES (
    p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
    v_final_tokens, 1, v_multiplier
  );

  -- Log analytics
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

  -- Advance progress for all active scan_qr missions
  -- Wrapped so mission errors NEVER block the claim reward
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
