-- =============================================================
-- Migration 046: Backfill users.total_stamps and users.tier from wallet
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause:
--   users.total_stamps and users.tier are denormalized columns that were
--   never updated when stamps were added via admin adjustment (before
--   migration 038) or via QR claim (before migration 037 / 045).
--   The wallet table is the authoritative source for current stamp balance.
--
-- This migration:
--   1. Syncs every users row to the corresponding wallet.stamps value.
--   2. Recalculates tier based on the correct stamp count.
--   3. Only updates rows where the values actually differ to minimise I/O.
-- =============================================================

UPDATE public.users u
SET
  total_stamps = w.stamps,
  tier = CASE
    WHEN w.stamps >= 100 THEN 'elite'
    WHEN w.stamps >= 30  THEN 'captain'
    WHEN w.stamps >= 10  THEN 'scout'
    ELSE 'rookie'
  END
FROM public.wallet w
WHERE w.user_id = u.id
  AND (
    u.total_stamps <> w.stamps
    OR u.tier <> CASE
      WHEN w.stamps >= 100 THEN 'elite'
      WHEN w.stamps >= 30  THEN 'captain'
      WHEN w.stamps >= 10  THEN 'scout'
      ELSE 'rookie'
    END
  );
