-- =============================================================
-- Migration 068: add 'fixed_datetime' reward expiry type
-- =============================================================
-- The expiry model already supports fixed expiries via the timestamptz
-- column expiry_fixed_date (computed into reward_redemptions.expires_at by
-- redeem_reward). This adds a distinct 'fixed_datetime' type so admins can
-- pick a date-only ('fixed_date') OR an exact date+time ('fixed_datetime')
-- expiry — both reuse the SAME expiry_fixed_date column. No new columns/tables.
-- Existing rows (none / days_after_redemption / fixed_date) keep working.
-- =============================================================

-- Allow the new value on the CHECK constraint (existing inline constraint name).
ALTER TABLE public.reward_catalog DROP CONSTRAINT IF EXISTS reward_catalog_expiry_type_check;
ALTER TABLE public.reward_catalog
  ADD CONSTRAINT reward_catalog_expiry_type_check
  CHECK (expiry_type IS NULL OR expiry_type IN ('none','days_after_redemption','fixed_date','fixed_datetime'));

-- redeem_reward: treat both fixed types identically (both read expiry_fixed_date).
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

  -- 'none' → never; fixed_date / fixed_datetime → the stored timestamp;
  -- otherwise → now() + N days.
  v_expires_at := CASE
    WHEN COALESCE(v_reward.expiry_type, 'days_after_redemption') = 'none'
      THEN NULL
    WHEN v_reward.expiry_type IN ('fixed_date', 'fixed_datetime')
      THEN v_reward.expiry_fixed_date
    ELSE now() + (COALESCE(v_reward.expiry_days, 30) || ' days')::interval
  END;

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
