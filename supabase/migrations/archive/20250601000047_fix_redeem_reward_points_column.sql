-- =============================================================
-- Migration 047: Fix redeem_reward — points_cost → points_required
-- =============================================================
-- Root cause:
--   redeem_reward RPC (migration 040) selects `points_cost` from
--   reward_catalog, but the actual column is `points_required`.
--   PL/pgSQL validates column references at runtime, so CREATE OR REPLACE
--   succeeded silently — but every call to redeem_reward throws
--   "column points_cost does not exist" and the client sees
--   "Something went wrong. Please try again."
-- =============================================================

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
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Lock reward row
  SELECT id, name, points_required, stock_remaining, is_active,
         expiry_type, expiry_days, expiry_fixed_date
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

  v_total_cost := v_reward.points_required * p_quantity;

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

  -- Resolve expiry based on per-reward config (falls back to 30-day default)
  -- expiry_type column may not exist yet (added in migration 050) — COALESCE handles NULL
  v_expires_at := CASE COALESCE(v_reward.expiry_type, 'days_after_redemption')
    WHEN 'none'                  THEN NULL
    WHEN 'fixed_date'            THEN v_reward.expiry_fixed_date
    ELSE now() + (COALESCE(v_reward.expiry_days, 30) || ' days')::interval
  END;

  -- Record redemption
  INSERT INTO public.reward_redemptions (user_id, reward_id, points_spent, status, expires_at)
  VALUES (p_user_id, p_reward_id, v_total_cost, 'active', v_expires_at);

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'reward_redemption', p_user_id,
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
