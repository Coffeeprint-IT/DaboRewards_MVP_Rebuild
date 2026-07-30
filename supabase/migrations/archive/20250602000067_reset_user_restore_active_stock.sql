-- =============================================================
-- Migration 067: factory reset returns ACTIVE redemption stock
-- =============================================================
-- Fixes an inventory leak: admin_reset_user deleted the user's redemptions
-- but never returned the reserved stock. Mirrors the Cancel & Refund rule
-- (migration 065) — only ACTIVE redemptions (unconsumed reservations) are
-- returned to inventory; 'used' stays consumed; 'expired'/'cancelled' unchanged.
-- Clamped to stock_total so remaining can never exceed total.
-- Pure CREATE OR REPLACE; no schema/table/constraint changes.
-- =============================================================

CREATE OR REPLACE FUNCTION public.admin_reset_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'user_not_found: %', p_user_id;
  END IF;

  -- Wallet back to the newly-registered baseline (1 welcome ticket).
  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 1, stamps = 0
  WHERE user_id = p_user_id;

  -- Users row back to baseline (identity + referral_code preserved).
  UPDATE public.users
  SET total_stamps = 0, current_stamp_progress = 0, tier = 'rookie'
  WHERE id = p_user_id;

  -- Return stock for ACTIVE (unconsumed) redemptions only — consistent with
  -- Cancel & Refund. Done BEFORE deleting the redemption rows. Clamped to total.
  UPDATE public.reward_catalog rc
  SET stock_remaining = LEAST(rc.stock_total, rc.stock_remaining + agg.cnt)
  FROM (
    SELECT reward_id, COUNT(*)::int AS cnt
    FROM public.reward_redemptions
    WHERE user_id = p_user_id AND status = 'active'
    GROUP BY reward_id
  ) agg
  WHERE rc.id = agg.reward_id;

  -- Clear all per-user activity/progress history.
  DELETE FROM public.reward_redemptions        WHERE user_id = p_user_id;
  DELETE FROM public.campaign_entries          WHERE user_id = p_user_id;
  DELETE FROM public.spin_history              WHERE user_id = p_user_id;
  DELETE FROM public.claim_history             WHERE user_id = p_user_id;
  DELETE FROM public.mission_progress          WHERE user_id = p_user_id;
  DELETE FROM public.mission_condition_progress WHERE user_id = p_user_id;
  DELETE FROM public.daily_streaks             WHERE user_id = p_user_id;

  -- Release the QR codes this user had claimed so a fresh account can re-earn.
  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE used_by = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_user(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_reset_user(uuid) TO authenticated;
