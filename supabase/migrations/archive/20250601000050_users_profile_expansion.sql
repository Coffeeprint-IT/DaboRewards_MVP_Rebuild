-- =============================================================
-- Migration 050: Expand users profile fields
-- =============================================================
-- Adds first_name, last_name, date_of_birth, address columns.
-- Backfills first_name + last_name from existing full_name using
-- a best-effort split on the first space.
-- =============================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS first_name    text,
  ADD COLUMN IF NOT EXISTS last_name     text,
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS address       text;

-- Best-effort backfill: split full_name at first space
UPDATE public.users
SET
  first_name = split_part(full_name, ' ', 1),
  last_name  = CASE
    WHEN position(' ' IN full_name) > 0
    THEN substring(full_name FROM position(' ' IN full_name) + 1)
    ELSE NULL
  END
WHERE full_name IS NOT NULL
  AND first_name IS NULL;
