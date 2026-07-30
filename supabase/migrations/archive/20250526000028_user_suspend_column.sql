-- =============================================================
-- Migration 028: Add is_suspended column to users table
-- Allows admins to temporarily suspend user accounts.
-- =============================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT FALSE;

-- Ensure the listAdminUsers RPC (or view) returns this field.
-- Admins can query it via the existing select * or explicit selects.

COMMENT ON COLUMN public.users.is_suspended IS
  'When TRUE the user cannot authenticate (enforced at application level). Set by admin only.';
