-- =============================================================
-- Migration: auto-sync users.total_stamps + users.tier on wallet.stamps change
--
-- Root cause: _credit_wallet only updates wallet.stamps. The users table
-- columns total_stamps and tier were only synced in two places:
--   - admin_adjust_wallet (admin tool)
--   - claim_qr (QR scan path)
-- Any stamp credit from missions, referrals, daily streak, etc. went
-- through _credit_wallet and left users.total_stamps/tier stale.
--
-- Fix: trigger on wallet AFTER UPDATE OF stamps — fires for every stamp
-- change regardless of which function caused it.
-- =============================================================

CREATE OR REPLACE FUNCTION public._sync_tier_on_stamp_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.stamps IS DISTINCT FROM OLD.stamps THEN
    UPDATE public.users
    SET total_stamps = NEW.stamps,
        tier         = public.get_tier_for_stamps(NEW.stamps::integer)
    WHERE id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

-- Drop first so re-running the migration is safe
DROP TRIGGER IF EXISTS trg_sync_tier_on_stamp_change ON public.wallet;

CREATE TRIGGER trg_sync_tier_on_stamp_change
  AFTER UPDATE OF stamps ON public.wallet
  FOR EACH ROW
  EXECUTE FUNCTION public._sync_tier_on_stamp_change();


-- Backfill: sync any users whose total_stamps/tier is already out of date
-- (catches the current test account and anyone else affected before this fix)
UPDATE public.users u
SET total_stamps = w.stamps,
    tier         = public.get_tier_for_stamps(w.stamps::integer)
FROM public.wallet w
WHERE w.user_id = u.id
  AND (u.total_stamps <> w.stamps OR u.tier <> public.get_tier_for_stamps(w.stamps::integer));
