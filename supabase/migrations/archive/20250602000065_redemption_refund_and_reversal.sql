-- =============================================================
-- Migration 065: redemption refund + reversal lifecycle
-- =============================================================
-- Extends admin_update_redemption_status (no new table) so admins can run a
-- complete redemption lifecycle, reusing existing wallet + analytics plumbing:
--   * Cancel & Refund (p_refund=true): credit points_spent back via the
--     existing _credit_wallet helper + restore reward stock (+1), once.
--   * Reverse a mistaken 'used' → 'active': clears used_at / used_by.
--   * Reactivate an 'expired' → 'active': bumps expires_at (+30 days).
--   * Every transition is audited to the existing analytics table.
-- Backward compatible: p_refund defaults to false (current behaviour).
-- =============================================================

DROP FUNCTION IF EXISTS public.admin_update_redemption_status(uuid, text, uuid);

CREATE OR REPLACE FUNCTION public.admin_update_redemption_status(
  p_redemption_id uuid,
  p_status        text,
  p_used_by       uuid    DEFAULT NULL,
  p_refund        boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row     public.reward_redemptions%ROWTYPE;
  v_admin   uuid := auth.uid();
  v_did_refund boolean := false;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF p_status NOT IN ('active', 'used', 'expired', 'cancelled') THEN
    RAISE EXCEPTION 'invalid_status: %', p_status;
  END IF;

  SELECT * INTO v_row FROM public.reward_redemptions WHERE id = p_redemption_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'redemption_not_found: %', p_redemption_id;
  END IF;

  -- Cancel & refund: credit points back + restore stock, exactly once,
  -- and only when leaving a non-cancelled state (guards against double refund).
  IF p_status = 'cancelled' AND p_refund AND v_row.status <> 'cancelled' THEN
    PERFORM public._credit_wallet(v_row.user_id, 'points', v_row.points_spent::numeric);
    UPDATE public.reward_catalog
       SET stock_remaining = stock_remaining + 1
     WHERE id = v_row.reward_id;
    v_did_refund := true;
  END IF;

  UPDATE public.reward_redemptions
  SET
    status     = p_status,
    -- 'used' stamps consumption; reverting to 'active' clears it.
    used_at    = CASE WHEN p_status = 'used'   THEN now()
                      WHEN p_status = 'active' THEN NULL
                      ELSE used_at END,
    used_by    = CASE WHEN p_status = 'used'   THEN COALESCE(p_used_by, v_admin)
                      WHEN p_status = 'active' THEN NULL
                      ELSE used_by END,
    -- Reactivating an expired redemption gives it a fresh 30-day window.
    expires_at = CASE WHEN p_status = 'active' AND v_row.status = 'expired'
                      THEN now() + interval '30 days'
                      ELSE expires_at END
  WHERE id = p_redemption_id;

  -- Audit trail via the existing analytics table. Uses the allowed
  -- 'reward_redeem' event_type (the analytics CHECK constraint) and records
  -- the lifecycle action in metadata. Non-fatal.
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'reward_redeem', v_row.user_id,
      jsonb_build_object(
        'action',        'status_change',
        'redemption_id', p_redemption_id,
        'from_status',   v_row.status,
        'to_status',     p_status,
        'refunded',      v_did_refund,
        'points',        v_row.points_spent,
        'admin_id',      v_admin
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text, uuid, boolean) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text, uuid, boolean) TO authenticated;
