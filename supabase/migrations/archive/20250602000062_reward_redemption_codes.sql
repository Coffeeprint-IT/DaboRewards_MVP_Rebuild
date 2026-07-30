-- =============================================================
-- Migration 062: Reward redemption codes + admin consumption
-- =============================================================
-- Extends the EXISTING reward_redemptions instance table (one row per
-- redeemed reward). NON-DESTRUCTIVE, reuses existing status lifecycle
-- ('active' | 'used' | 'expired' | 'cancelled'). No new tables.
--
--  1. redemption_code  — short, unique, human/scannable per-instance code
--  2. used_by          — which admin consumed the reward (attribution)
--  3. redeem_reward     → generate a unique redemption_code on each redeem
--  4. get_user_redemptions → also return redemption_code
--  5. admin_update_redemption_status → record used_by when marking 'used'
--  6. admin_list_redemptions → admin-only listing for the Redemptions screen
-- =============================================================

-- ── 1. New columns ─────────────────────────────────────────────────────────────
ALTER TABLE public.reward_redemptions
  ADD COLUMN IF NOT EXISTS redemption_code text,
  ADD COLUMN IF NOT EXISTS used_by         uuid REFERENCES public.users(id) ON DELETE SET NULL;

-- ── 2. Backfill codes for already-redeemed rows (deterministic from id) ─────────
UPDATE public.reward_redemptions
SET redemption_code = 'RDM-' || upper(substr(md5(id::text), 1, 8))
WHERE redemption_code IS NULL;

-- Enforce uniqueness going forward.
CREATE UNIQUE INDEX IF NOT EXISTS reward_redemptions_redemption_code_key
  ON public.reward_redemptions (redemption_code);

-- ── 3. redeem_reward — generate a unique code per redemption ────────────────────
CREATE OR REPLACE FUNCTION public.redeem_reward(
  p_user_id   uuid,
  p_reward_id uuid,
  p_quantity  integer DEFAULT 1
)
RETURNS TABLE (
  result          text,
  points_spent    integer,
  stock_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_reward     RECORD;
  v_wallet     RECORD;
  v_total_cost integer;
  v_expires_at timestamptz;
  v_code       text;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT id, name, points_required, stock_remaining, is_active,
         expiry_type, expiry_days, expiry_fixed_date
  INTO v_reward
  FROM public.reward_catalog
  WHERE id = p_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer; RETURN;
  END IF;
  IF NOT v_reward.is_active THEN
    RETURN QUERY SELECT 'not_active'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;
  IF v_reward.stock_remaining < p_quantity THEN
    RETURN QUERY SELECT 'out_of_stock'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;

  v_total_cost := v_reward.points_required * p_quantity;

  SELECT points INTO v_wallet FROM public.wallet WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.points < v_total_cost THEN
    RETURN QUERY SELECT 'insufficient_points'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;

  UPDATE public.wallet SET points = points - v_total_cost WHERE user_id = p_user_id;
  UPDATE public.reward_catalog SET stock_remaining = stock_remaining - p_quantity WHERE id = p_reward_id;

  v_expires_at := CASE COALESCE(v_reward.expiry_type, 'days_after_redemption')
    WHEN 'none'       THEN NULL
    WHEN 'fixed_date' THEN v_reward.expiry_fixed_date
    ELSE now() + (COALESCE(v_reward.expiry_days, 30) || ' days')::interval
  END;

  -- Generate a unique 8-char redemption code (same style as referral_code).
  LOOP
    v_code := 'RDM-' || upper(left(md5(gen_random_uuid()::text), 8));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.reward_redemptions WHERE redemption_code = v_code
    );
  END LOOP;

  INSERT INTO public.reward_redemptions (user_id, reward_id, points_spent, status, expires_at, redemption_code)
  VALUES (p_user_id, p_reward_id, v_total_cost, 'active', v_expires_at, v_code);

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('reward_redemption', p_user_id,
      jsonb_build_object('reward_id', p_reward_id, 'reward_name', v_reward.name,
                         'points_spent', v_total_cost, 'quantity', p_quantity,
                         'redemption_code', v_code));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'redeemed'::text, v_total_cost, (v_reward.stock_remaining - p_quantity);
END;
$$;

-- ── 4. get_user_redemptions — also return redemption_code ───────────────────────
-- Adding an output column changes the return type, which CREATE OR REPLACE
-- cannot do — drop the existing function first, then recreate + re-grant.
DROP FUNCTION IF EXISTS public.get_user_redemptions(uuid);

CREATE OR REPLACE FUNCTION public.get_user_redemptions(p_user_id uuid)
RETURNS TABLE (
  id              uuid,
  reward_id       uuid,
  reward_name     text,
  reward_image    text,
  points_spent    integer,
  status          text,
  redeemed_at     timestamptz,
  expires_at      timestamptz,
  used_at         timestamptz,
  redemption_code text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RETURN;
  END IF;

  UPDATE public.reward_redemptions
  SET    status     = 'expired'
  WHERE  user_id    = p_user_id
    AND  status     = 'active'
    AND  expires_at IS NOT NULL
    AND  expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.reward_id, rc.name, rc.image_url, rr.points_spent,
           rr.status, rr.redeemed_at, rr.expires_at, rr.used_at, rr.redemption_code
    FROM  public.reward_redemptions rr
    JOIN  public.reward_catalog     rc ON rc.id = rr.reward_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_user_redemptions(uuid) TO authenticated;

-- ── 5. admin_update_redemption_status — record consuming admin (used_by) ────────
-- Drop the old 2-arg form first (adding a defaulted param would make PostgREST
-- calls ambiguous), then recreate as a superset.
DROP FUNCTION IF EXISTS public.admin_update_redemption_status(uuid, text);

CREATE OR REPLACE FUNCTION public.admin_update_redemption_status(
  p_redemption_id uuid,
  p_status        text,
  p_used_by       uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF p_status NOT IN ('active', 'used', 'expired', 'cancelled') THEN
    RAISE EXCEPTION 'invalid_status: %', p_status;
  END IF;

  UPDATE public.reward_redemptions
  SET
    status  = p_status,
    used_at = CASE WHEN p_status = 'used' THEN now() ELSE used_at END,
    used_by = CASE WHEN p_status = 'used' THEN COALESCE(p_used_by, auth.uid()) ELSE used_by END
  WHERE id = p_redemption_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'redemption_not_found: %', p_redemption_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text, uuid) TO authenticated;

-- ── 6. admin_list_redemptions — admin-only listing for the Redemptions screen ───
CREATE OR REPLACE FUNCTION public.admin_list_redemptions(p_limit integer DEFAULT 200)
RETURNS TABLE (
  id              uuid,
  redemption_code text,
  status          text,
  points_spent    integer,
  redeemed_at     timestamptz,
  expires_at      timestamptz,
  used_at         timestamptz,
  user_id         uuid,
  user_name       text,
  user_phone      text,
  reward_id       uuid,
  reward_name     text,
  reward_image    text,
  used_by         uuid,
  used_by_name    text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Keep statuses consistent with the consumer view (lazy auto-expire).
  UPDATE public.reward_redemptions
  SET    status = 'expired'
  WHERE  status = 'active' AND expires_at IS NOT NULL AND expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.redemption_code, rr.status, rr.points_spent,
           rr.redeemed_at, rr.expires_at, rr.used_at,
           rr.user_id, u.full_name, u.phone,
           rr.reward_id, rc.name, rc.image_url,
           rr.used_by, au.full_name
    FROM  public.reward_redemptions rr
    JOIN  public.users          u  ON u.id  = rr.user_id
    JOIN  public.reward_catalog rc ON rc.id = rr.reward_id
    LEFT JOIN public.users      au ON au.id = rr.used_by
    ORDER BY rr.redeemed_at DESC
    LIMIT p_limit;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_redemptions(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_list_redemptions(integer) TO authenticated;
