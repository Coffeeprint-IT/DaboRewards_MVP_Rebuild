-- =============================================================
-- Migration 040: Reward redemption lifecycle upgrade
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause (Section B):
--   reward_redemptions table (migration 031) has:
--     status IN ('pending', 'fulfilled', 'cancelled')
--     no expires_at column
--     no used_at column
--   After redemption, reward disappears entirely from UI.
--   No "My Rewards" history page exists.
--
-- Fix:
--   1. Add expires_at timestamptz (nullable — non-expiring rewards stay NULL)
--   2. Add used_at timestamptz (nullable — set when status = 'used')
--   3. Expand status CHECK to include 'active' | 'used' | 'expired'
--      (map old 'pending' → 'active', 'fulfilled' → 'used', 'cancelled' stays)
--   4. Migrate existing rows to new status values
--   5. Add get_user_redemptions(uuid) RPC for consumer page
--   6. Add admin_update_redemption_status(uuid, text) RPC for admin
-- =============================================================

-- Step 1: Add new columns
ALTER TABLE public.reward_redemptions
  ADD COLUMN IF NOT EXISTS expires_at  timestamptz,
  ADD COLUMN IF NOT EXISTS used_at     timestamptz;

-- Step 2: Migrate existing status values
-- 'pending'   → 'active'   (redemption recorded, awaiting fulfilment)
-- 'fulfilled' → 'used'     (reward has been used / collected)
-- 'cancelled' stays as-is

ALTER TABLE public.reward_redemptions
  DROP CONSTRAINT IF EXISTS reward_redemptions_status_check;

-- Update existing rows before adding new constraint
UPDATE public.reward_redemptions
SET status = 'active'
WHERE status = 'pending';

UPDATE public.reward_redemptions
SET
  status  = 'used',
  used_at = redeemed_at   -- best approximation; exact used_at unknown
WHERE status = 'fulfilled';

-- Step 3: Add expanded status constraint
ALTER TABLE public.reward_redemptions
  ADD CONSTRAINT reward_redemptions_status_check
    CHECK (status IN ('active', 'used', 'expired', 'cancelled'));

-- Step 4: Update redeem_reward RPC to use 'active' status
-- (redeem_reward was defined in migration 031)
CREATE OR REPLACE FUNCTION public.redeem_reward(
  p_user_id  uuid,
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
BEGIN
  -- Caller must be who they claim
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Lock reward row
  SELECT id, name, points_cost, stock_remaining, is_active
  INTO v_reward
  FROM public.reward_catalog
  WHERE id = p_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF NOT v_reward.is_active THEN
    RETURN QUERY SELECT 'not_active'::text, NULL::integer, v_reward.stock_remaining;
    RETURN;
  END IF;

  IF v_reward.stock_remaining < p_quantity THEN
    RETURN QUERY SELECT 'out_of_stock'::text, NULL::integer, v_reward.stock_remaining;
    RETURN;
  END IF;

  v_total_cost := v_reward.points_cost * p_quantity;

  -- Check wallet balance
  SELECT points INTO v_wallet
  FROM public.wallet
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_wallet.points < v_total_cost THEN
    RETURN QUERY SELECT 'insufficient_points'::text, NULL::integer, v_reward.stock_remaining;
    RETURN;
  END IF;

  -- Deduct points
  UPDATE public.wallet
  SET points = points - v_total_cost
  WHERE user_id = p_user_id;

  -- Decrement stock
  UPDATE public.reward_catalog
  SET stock_remaining = stock_remaining - p_quantity
  WHERE id = p_reward_id;

  -- Record redemption with 'active' status + expiry (30 days from now by default)
  INSERT INTO public.reward_redemptions (
    user_id, reward_id, points_spent, status, expires_at
  )
  VALUES (
    p_user_id, p_reward_id, v_total_cost, 'active',
    now() + interval '30 days'
  );

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'reward_redemption',
      p_user_id,
      jsonb_build_object(
        'reward_id',    p_reward_id,
        'reward_name',  v_reward.name,
        'points_spent', v_total_cost,
        'quantity',     p_quantity
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT
    'redeemed'::text,
    v_total_cost,
    (v_reward.stock_remaining - p_quantity);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.redeem_reward(uuid, uuid, integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.redeem_reward(uuid, uuid, integer) TO authenticated;

-- Step 5: get_user_redemptions RPC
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

-- Step 6: admin_update_redemption_status RPC
CREATE OR REPLACE FUNCTION public.admin_update_redemption_status(
  p_redemption_id uuid,
  p_status        text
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
    used_at = CASE WHEN p_status = 'used' THEN now() ELSE used_at END
  WHERE id = p_redemption_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'redemption_not_found: %', p_redemption_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text) TO authenticated;
