-- =============================================================
-- Migration 051: Full System Audit Fixes
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Issues resolved:
--
-- A. reward_redemptions.status DEFAULT 'pending' violates CHECK constraint
--    Migration 040 added: CHECK (status IN ('active','used','expired','cancelled'))
--    But left DEFAULT as 'pending' — any INSERT without explicit status fails.
--    Fix: change DEFAULT to 'active'.
--
-- B. Old redeem_reward(uuid, uuid) overload from migration 031 still exists.
--    TypeScript calls supabase.rpc('redeem_reward', {p_user_id, p_reward_id})
--    with 2 named args → PostgreSQL resolves to EXACT 2-arg match → old function
--    → inserts with DEFAULT 'pending' → CHECK violation → "Something went wrong".
--    Fix: DROP the old 2-arg overload. The 3-arg version (DEFAULT 1) will
--    now be matched when called with 2 named args.
--
-- C. claim_qr: tier thresholds are hardcoded (10/30/100) in UPDATE users
--    but tiers table now has (20/40/100) after admin edits. Fix: derive tier
--    from the tiers table dynamically.
--
-- D. get_user_redemptions: ensure it always joins correctly with reward_catalog.
-- =============================================================

-- ── A. Fix reward_redemptions status DEFAULT ──────────────────────────────────
ALTER TABLE public.reward_redemptions
  ALTER COLUMN status SET DEFAULT 'active';

-- ── B. Drop the old 2-arg redeem_reward overload ──────────────────────────────
-- After this drop, supabase.rpc('redeem_reward', {p_user_id, p_reward_id})
-- will match redeem_reward(uuid, uuid, integer DEFAULT 1) — the correct version.
DROP FUNCTION IF EXISTS public.redeem_reward(uuid, uuid);

-- ── C. Fix claim_qr — derive tier from tiers table ────────────────────────────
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
  v_new_tier        text;
  v_new_stamps      integer;
BEGIN
  -- Caller must be the user they are claiming for
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Ensure wallet row exists (creates with zero balances if missing)
  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Lock QR master row
  SELECT id, is_used INTO v_qr FROM public.qr_master WHERE code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::integer, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Lock security row
  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Check lockout
  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::integer, NULL::integer, v_sec.lu, 0::integer;
    RETURN;
  END IF;

  -- Validate PIN
  IF v_sec.pin <> p_pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;
    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count,
          locked_until = now() + (v_lockout_mins || ' minutes')::interval,
          last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'pin_locked'::text, NULL::integer, NULL::integer,
        (now() + (v_lockout_mins || ' minutes')::interval), 0::integer;
    ELSE
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::integer, NULL::integer,
        NULL::timestamptz, (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  -- PIN valid — reset failed attempts
  UPDATE public.qr_security
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- Lookup merchant/campaign binding
  SELECT merchant_id, location_id, campaign_id, COALESCE(token_reward, 1) AS token_reward
  INTO v_mapping FROM public.qr_merchant_mapping WHERE qr_code = p_qr_code;

  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_location_id := v_mapping.location_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
  END IF;

  -- Apply tier multiplier (reads from tiers table — respects admin-configured thresholds)
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := GREATEST(1, CEIL(v_base_tokens * v_multiplier)::integer);

  -- Mark QR as used
  UPDATE public.qr_master SET is_used = TRUE, used_by = p_user_id, used_at = now() WHERE id = v_qr.id;

  -- Credit wallet: tokens + 1 stamp
  PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
  PERFORM public._credit_wallet(p_user_id, 'stamps', 1);

  -- Sync users.total_stamps and users.tier from tiers table (dynamic thresholds)
  BEGIN
    SELECT total_stamps + 1 INTO v_new_stamps FROM public.users WHERE id = p_user_id;
    IF FOUND THEN
      SELECT t.slug INTO v_new_tier
      FROM public.tiers t
      WHERE t.min_stamps <= v_new_stamps
      ORDER BY t.min_stamps DESC
      LIMIT 1;

      UPDATE public.users
      SET total_stamps = v_new_stamps,
          tier = COALESCE(v_new_tier, 'rookie')
      WHERE id = p_user_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Record claim history (non-fatal)
  BEGIN
    INSERT INTO public.claim_history (user_id, qr_id, merchant_id, location_id, campaign_id, tokens_earned, stamps_earned, tier_multiplier, base_token_reward)
    VALUES (p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id, v_final_tokens, 1, v_multiplier, v_base_tokens);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('qr_claim', p_user_id,
      jsonb_build_object('qr_code', p_qr_code, 'merchant_id', v_merchant_id,
                         'tokens_earned', v_final_tokens, 'multiplier', v_multiplier));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Advance scan_qr mission progress (non-fatal)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'claimed'::text, v_final_tokens, 1::integer, NULL::timestamptz, NULL::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) TO authenticated;

-- ── D. Fix get_user_redemptions — ensure expiry auto-update works ──────────────
CREATE OR REPLACE FUNCTION public.get_user_redemptions(p_user_id uuid)
RETURNS TABLE (
  id           uuid,
  reward_id    uuid,
  reward_name  text,
  reward_image text,
  points_spent integer,
  status       text,
  redeemed_at  timestamptz,
  expires_at   timestamptz,
  used_at      timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Auto-expire any redemptions past their expiry date
  UPDATE public.reward_redemptions
  SET status = 'expired'
  WHERE user_id    = p_user_id
    AND status     = 'active'
    AND expires_at IS NOT NULL
    AND expires_at < now();

  RETURN QUERY
    SELECT
      rr.id,
      rr.reward_id,
      rc.name            AS reward_name,
      rc.image_url       AS reward_image,
      rr.points_spent,
      rr.status,
      rr.redeemed_at,
      rr.expires_at,
      rr.used_at
    FROM public.reward_redemptions rr
    JOIN public.reward_catalog rc ON rc.id = rr.reward_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_user_redemptions(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_user_redemptions(uuid) TO authenticated;
