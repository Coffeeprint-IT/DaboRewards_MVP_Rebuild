-- =============================================================
-- Migration 066: full user reset + integrity-safe user delete
-- =============================================================
-- 1. admin_reset_user  — factory-reset a user to newly-registered state
--    (wallet→welcome, tier→rookie, clears all activity history, releases
--    their claimed QR codes). Reuses the reset_consumer_demo pattern.
-- 2. clear_qr_master_on_user_delete trigger — BEFORE DELETE on users clears
--    BOTH used_by + used_at (+ is_used) on the user's qr_master rows, so the
--    FK ON DELETE SET NULL can no longer violate qr_master_used_fields_consistent.
-- 3. admin_delete_user — admin-gated entry point that deletes the user row
--    (CASCADEs handle wallet/redemptions/history; the trigger handles qr_master).
-- Additive: no schema/constraint changes; reuses existing CASCADEs + is_admin().
-- =============================================================

-- ── 1. Full factory reset ──────────────────────────────────────────────────────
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

-- ── 2. Keep qr_master consistent across ANY user delete path ────────────────────
CREATE OR REPLACE FUNCTION public.clear_qr_master_on_user_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Clear all three fields together (the FK's ON DELETE SET NULL would clear
  -- only used_by and leave used_at, violating qr_master_used_fields_consistent).
  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE used_by = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_clear_qr_master_before_user_delete ON public.users;
CREATE TRIGGER trg_clear_qr_master_before_user_delete
  BEFORE DELETE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_qr_master_on_user_delete();

-- ── 3. Admin-gated delete entry point ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Deleting the public.users row cascades to wallet / redemptions / history;
  -- the BEFORE DELETE trigger clears qr_master safely first.
  -- NOTE: the corresponding auth.users identity is intentionally left intact
  -- (full auth deletion requires the service-role admin API).
  DELETE FROM public.users WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found: %', p_user_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_user(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO authenticated;
