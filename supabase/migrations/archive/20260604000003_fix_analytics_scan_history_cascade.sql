-- =============================================================
-- Migration: Fix analytics + scan_history user deletion
-- Root cause:
--   Both tables declare user_id as REFERENCES public.users(id)
--   ON DELETE SET NULL.  When a user is deleted (or reset), their
--   rows are kept with user_id = NULL instead of being removed —
--   leaving orphaned data that can never be attributed to anyone.
--
-- Fix:
--   1. Re-create both FKs as ON DELETE CASCADE so user deletion
--      automatically removes all related rows.
--   2. Update admin_reset_user to also DELETE from analytics and
--      scan_history (so a "reset" — which doesn't delete the user
--      row — still clears their history).
--   3. Clean up existing orphaned NULL-user_id rows that were
--      created by previous SET NULL deletes.
-- =============================================================

-- ── 1. Fix analytics FK ──────────────────────────────────────────────────────

ALTER TABLE public.analytics
  DROP CONSTRAINT IF EXISTS analytics_user_id_fkey;

ALTER TABLE public.analytics
  ADD CONSTRAINT analytics_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- ── 2. Fix scan_history FK ───────────────────────────────────────────────────

ALTER TABLE public.scan_history
  DROP CONSTRAINT IF EXISTS scan_history_user_id_fkey;

ALTER TABLE public.scan_history
  ADD CONSTRAINT scan_history_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- ── 3. Remove existing orphaned rows (user already gone, user_id = NULL) ─────
--   These were left behind by the old SET NULL behaviour.
--   Safe to delete: user_id is null so they can never be attributed.

DELETE FROM public.analytics    WHERE user_id IS NULL;
DELETE FROM public.scan_history WHERE user_id IS NULL;

-- Note: admin_reset_user in the consolidated schema already correctly deletes
-- from analytics and scan_history. No rewrite needed here.
