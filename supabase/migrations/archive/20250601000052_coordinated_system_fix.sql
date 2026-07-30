-- =============================================================
-- Migration 052: Coordinated System Fix
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Audit findings addressed:
--
-- A. claim_qr — still the migration_034 version in DB despite migrations
--    037/045/048/051 all supposedly being applied. The live function uses
--    floor() not CEIL(), doesn't derive tier from tiers table, and has
--    hardcoded thresholds. This migration definitively replaces it.
--
-- B. Backfill expires_at on 5 existing redemptions that have expires_at = null
--    because they were redeemed via the old 2-arg overload (before migration
--    051 dropped it). Set expires_at = redeemed_at + 30 days where null.
--
-- C. Recalculate users.tier for all users based on current wallet.stamps and
--    the tiers table thresholds (which were changed by admin to 20/40/100
--    from original 10/30/100 — so some users' cached tier is stale).
-- =============================================================

-- ── A. Replace claim_qr with fully-fixed version ─────────────────────────────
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
  v_new_stamps      integer;
  v_new_tier        text;
BEGIN
  -- Caller must be authenticated as p_user_id
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Ensure wallet row exists (prevents wallet_not_found exception for new accounts)
  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Lock QR master row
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

  -- Lock security row (use alias to avoid variable_conflict with OUT column)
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
    RETURN QUERY SELECT 'pin_locked'::text, NULL::integer, NULL::integer,
                        v_sec.lu, 0::integer;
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

  -- PIN valid — clear lockout state
  UPDATE public.qr_security
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- Resolve merchant/campaign binding
  SELECT merchant_id, location_id, campaign_id,
         COALESCE(token_reward, 1) AS token_reward
  INTO v_mapping
  FROM public.qr_merchant_mapping
  WHERE qr_code = p_qr_code;

  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_location_id := v_mapping.location_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
  END IF;

  -- Apply tier multiplier — reads from tiers table (respects admin-configured values)
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  -- CEIL so Scout (1.5×) on base 1 → 2 tokens, Captain (2×) → 2, Elite (3×) → 3
  v_final_tokens := GREATEST(1, CEIL(v_base_tokens * v_multiplier)::integer);

  -- Mark QR used
  UPDATE public.qr_master
  SET is_used = TRUE, used_by = p_user_id, used_at = now()
  WHERE id = v_qr.id;

  -- Credit wallet: tokens + 1 stamp via _credit_wallet (handles stamps column)
  PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
  PERFORM public._credit_wallet(p_user_id, 'stamps', 1);

  -- Sync users.total_stamps and users.tier dynamically from tiers table
  BEGIN
    SELECT total_stamps + 1 INTO v_new_stamps
    FROM public.users WHERE id = p_user_id;

    IF FOUND THEN
      -- Derive new tier from tiers table (respects admin-configured thresholds)
      SELECT t.slug INTO v_new_tier
      FROM public.tiers t
      WHERE t.min_stamps <= v_new_stamps
      ORDER BY t.min_stamps DESC
      LIMIT 1;

      UPDATE public.users
      SET total_stamps = v_new_stamps,
          tier         = COALESCE(v_new_tier, 'rookie')
      WHERE id = p_user_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Record claim history (non-fatal)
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
      'qr_claim', p_user_id,
      jsonb_build_object(
        'qr_code',       p_qr_code,
        'merchant_id',   v_merchant_id,
        'campaign_id',   v_campaign_id,
        'tokens_earned', v_final_tokens,
        'multiplier',    v_multiplier
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Advance scan_qr mission progress (non-fatal)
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

-- ── B. Backfill expires_at on redemptions that have null expires_at ───────────
-- These were redeemed via the old 2-arg overload which didn't set expires_at.
-- Default: 30 days from redemption date (matching the reward_catalog default).
UPDATE public.reward_redemptions
SET expires_at = redeemed_at + INTERVAL '30 days'
WHERE expires_at IS NULL
  AND status = 'active';

-- ── C. Recalculate all users.tier from wallet.stamps + tiers table ────────────
-- Admin changed thresholds to scout=20, captain=40, elite=100.
-- Any user whose cached tier doesn't match their actual stamp count needs fixing.
UPDATE public.users u
SET tier = COALESCE(
  (SELECT t.slug
   FROM public.tiers t
   JOIN public.wallet w ON w.user_id = u.id
   WHERE t.min_stamps <= w.stamps
   ORDER BY t.min_stamps DESC
   LIMIT 1),
  'rookie'
)
WHERE EXISTS (SELECT 1 FROM public.wallet w WHERE w.user_id = u.id);
