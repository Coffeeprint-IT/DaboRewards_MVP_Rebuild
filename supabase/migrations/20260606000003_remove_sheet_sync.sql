-- ============================================================================
-- Remove Sheet Sync (permanent) — Testing only
-- ----------------------------------------------------------------------------
-- Sheet Sync is fully superseded by QR Management → Merchant Assignment, was
-- never configured or run (0 config rows, 0 log rows), and has no remaining
-- code references. Drop its database objects.
--
-- Drop order respects the FK: sheet_sync_log → sheet_sync_config.
-- The updated_at trigger on sheet_sync_config is dropped automatically with
-- the table; then its dedicated trigger function is removed.
-- ============================================================================

DROP TABLE IF EXISTS public.sheet_sync_log;
DROP TABLE IF EXISTS public.sheet_sync_config;          -- also drops trg_sheet_sync_config_updated_at
DROP FUNCTION IF EXISTS public._touch_sheet_sync_config();
