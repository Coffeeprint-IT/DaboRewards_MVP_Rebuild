-- =============================================================
-- Migration 060: Structured address fields on users
-- =============================================================
-- Adds structured address columns alongside the existing free-text
-- `address` column (migration 050). NON-DESTRUCTIVE:
--   * The legacy `address` column is KEPT (not dropped).
--   * Existing single-line address values are copied into address_line1
--     as a best-effort backfill so no data is orphaned.
--   * country defaults to 'Malaysia' for new and existing rows.
--
-- Decision: separate columns (not JSON) so Admin Dashboard can search,
-- filter, index and CSV-export individual parts cleanly.
-- =============================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS address_line1 text,
  ADD COLUMN IF NOT EXISTS address_line2 text,
  ADD COLUMN IF NOT EXISTS postcode      text,
  ADD COLUMN IF NOT EXISTS city          text,
  ADD COLUMN IF NOT EXISTS state         text,
  ADD COLUMN IF NOT EXISTS country       text DEFAULT 'Malaysia';

-- Best-effort backfill: move any legacy free-text address into line 1.
UPDATE public.users
SET address_line1 = address
WHERE address_line1 IS NULL
  AND address IS NOT NULL
  AND trim(address) <> '';

-- Default country for all existing rows that have none.
UPDATE public.users
SET country = 'Malaysia'
WHERE country IS NULL;
