-- =============================================================
-- Migration 031: Two fixes
--
-- Fix A: claim_qr — guarantee wallet row exists before crediting,
--         wrap claim_history INSERT so a missing public.users row
--         (e.g. test accounts) never blocks a successful QR claim.
--
-- Fix B: missions storage bucket — add the four standard
--         storage.objects RLS policies that migration 030 omitted.
-- =============================================================

-- ─── Fix A: claim_qr ─────────────────────────────────────────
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

  -- Ensure wallet row exists (safety net for accounts created outside the
  -- normal register_new_user flow, e.g. admin-created or test accounts).
  INSERT INTO public.wallet (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Credit wallet (tokens + 1 stamp)
  UPDATE public.wallet
  SET
    tokens = tokens + v_final_tokens,
    stamps = stamps + 1
  WHERE user_id = p_user_id;

  -- Increment user's lifetime stamp counter (best-effort — user row may not
  -- exist for test/admin-seeded accounts, so we wrap it)
  BEGIN
    UPDATE public.users
    SET total_stamps = total_stamps + 1
    WHERE id = p_user_id;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Record claim history (non-fatal — FK may fail for test accounts
  -- that have no public.users row; we must never block the actual reward)
  BEGIN
    INSERT INTO public.claim_history (
      user_id, qr_id, merchant_id, location_id, campaign_id,
      tokens_earned, stamps_earned, tier_multiplier
    )
    VALUES (
      p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
      v_final_tokens, 1, v_multiplier
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Log analytics (already non-fatal from migration 029)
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

  -- Advance progress for active scan_qr missions (non-fatal)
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


-- ─── Fix C: reward redemptions table + RPC ───────────────────

CREATE TABLE IF NOT EXISTS public.reward_redemptions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES public.wallet(user_id) ON DELETE CASCADE,
  reward_id    uuid        NOT NULL REFERENCES public.reward_catalog(id) ON DELETE RESTRICT,
  points_spent integer     NOT NULL,
  status       text        NOT NULL DEFAULT 'pending'
                               CHECK (status IN ('pending', 'fulfilled', 'cancelled')),
  redeemed_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY reward_redemptions_user_select
  ON public.reward_redemptions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY reward_redemptions_admin_all
  ON public.reward_redemptions FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.reward_redemptions TO authenticated;

-- =============================================================
-- redeem_reward RPC
-- Atomically: deduct points, decrement stock, log redemption.
-- Returns: 'redeemed' | 'insufficient_points' | 'out_of_stock' | 'not_found'
-- =============================================================
CREATE OR REPLACE FUNCTION public.redeem_reward(
  p_user_id  uuid,
  p_reward_id uuid
)
RETURNS TABLE (
  result        text,
  points_spent  integer,
  points_left   integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reward   RECORD;
  v_points   integer;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Lock and fetch reward
  SELECT id, points_required, stock_remaining INTO v_reward
  FROM public.reward_catalog
  WHERE id = p_reward_id AND is_active = TRUE
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_reward.stock_remaining <= 0 THEN
    RETURN QUERY SELECT 'out_of_stock'::text, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  -- Ensure wallet exists and get current points
  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  SELECT points INTO v_points FROM public.wallet WHERE user_id = p_user_id FOR UPDATE;

  IF v_points < v_reward.points_required THEN
    RETURN QUERY SELECT 'insufficient_points'::text, NULL::integer, v_points;
    RETURN;
  END IF;

  -- Deduct points
  UPDATE public.wallet
  SET points = points - v_reward.points_required
  WHERE user_id = p_user_id;

  -- Decrement stock
  UPDATE public.reward_catalog
  SET stock_remaining = stock_remaining - 1
  WHERE id = p_reward_id;

  -- Log redemption
  INSERT INTO public.reward_redemptions (user_id, reward_id, points_spent)
  VALUES (p_user_id, p_reward_id, v_reward.points_required);

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('reward_redeem', p_user_id,
            jsonb_build_object('reward_id', p_reward_id, 'points_spent', v_reward.points_required));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT
    'redeemed'::text,
    v_reward.points_required,
    (v_points - v_reward.points_required);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.redeem_reward(uuid, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.redeem_reward(uuid, uuid) TO authenticated;


-- ─── Fix B: missions storage bucket RLS policies ─────────────

-- Public read: anyone can view mission images
CREATE POLICY "public_read_missions"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'missions');

-- Authenticated users can upload mission images
CREATE POLICY "auth_insert_missions"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'missions');

-- Authenticated users can update their uploaded mission images
CREATE POLICY "auth_update_missions"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'missions');

-- Authenticated users can delete mission images
CREATE POLICY "auth_delete_missions"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'missions');
