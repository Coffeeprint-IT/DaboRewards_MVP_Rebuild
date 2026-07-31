-- ============================================================================
--  Reward redemption rules: free (0-point) rewards, per-user limit, and
--  partner-visit gating.
--
--  - points_required = 0 is allowed (no DB constraint blocked it; the admin form
--    just enforced >= 1, fixed separately).
--  - max_per_user: how many times ONE user may redeem this reward (NULL =
--    unlimited; 1 = once). Counts non-cancelled redemptions.
--  - requires_partner_visit: when true AND the reward has a provider
--    (merchant_id), only users who have scanned that provider's QR before
--    (a claim_history row for that merchant) may redeem it.
-- ============================================================================

ALTER TABLE public.reward_catalog
  ADD COLUMN IF NOT EXISTS max_per_user integer
    CHECK (max_per_user IS NULL OR max_per_user > 0),
  ADD COLUMN IF NOT EXISTS requires_partner_visit boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.reward_catalog.max_per_user IS
  'Max redemptions per user (NULL = unlimited, 1 = once). Counts non-cancelled redemptions.';
COMMENT ON COLUMN public.reward_catalog.requires_partner_visit IS
  'If true and merchant_id is set, only users who scanned this provider''s QR (claim_history) may redeem.';

-- Rewrite redeem_reward with the new gates (return shape unchanged).
CREATE OR REPLACE FUNCTION public.redeem_reward(p_user_id uuid, p_reward_id uuid, p_quantity integer DEFAULT 1)
 RETURNS TABLE(result text, points_spent integer, stock_remaining integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_reward     RECORD;
  v_wallet     RECORD;
  v_total_cost integer;
  v_expires_at timestamptz;
  v_code       text;
  v_claimed    integer;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT id, name, points_required, stock_remaining, is_active,
         expiry_type, expiry_days, expiry_fixed_date,
         merchant_id, max_per_user, requires_partner_visit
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

  -- Per-user redemption cap (non-cancelled redemptions count).
  IF v_reward.max_per_user IS NOT NULL THEN
    SELECT count(*) INTO v_claimed
    FROM public.reward_redemptions
    WHERE user_id = p_user_id AND reward_id = p_reward_id AND status <> 'cancelled';
    IF v_claimed + p_quantity > v_reward.max_per_user THEN
      RETURN QUERY SELECT 'limit_reached'::text, NULL::integer, v_reward.stock_remaining; RETURN;
    END IF;
  END IF;

  -- Partner-visit gating: must have scanned this provider's QR before.
  IF v_reward.requires_partner_visit AND v_reward.merchant_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.claim_history
      WHERE user_id = p_user_id AND merchant_id = v_reward.merchant_id
    ) THEN
      RETURN QUERY SELECT 'not_eligible'::text, NULL::integer, v_reward.stock_remaining; RETURN;
    END IF;
  END IF;

  v_total_cost := v_reward.points_required * p_quantity;

  SELECT points INTO v_wallet FROM public.wallet WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.points < v_total_cost THEN
    RETURN QUERY SELECT 'insufficient_points'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;

  UPDATE public.wallet SET points = points - v_total_cost WHERE user_id = p_user_id;
  UPDATE public.reward_catalog SET stock_remaining = stock_remaining - p_quantity WHERE id = p_reward_id;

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
$function$;
