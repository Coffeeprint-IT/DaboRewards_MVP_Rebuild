-- =============================================================
-- Migration: Fix campaign FK ON DELETE behaviour
--
-- Problem: deleting a campaign fails with FK violation because
--   qr_assignments.campaign_id has no ON DELETE rule (defaults
--   to RESTRICT).
--
-- Fix: change the FK to ON DELETE SET NULL so that deleting a
--   campaign simply nulls the campaign_id on any assignment rows
--   that referenced it — the assignment audit records are kept.
-- =============================================================

ALTER TABLE public.qr_assignments
  DROP CONSTRAINT IF EXISTS qr_assignments_campaign_id_fkey;

ALTER TABLE public.qr_assignments
  ADD CONSTRAINT qr_assignments_campaign_id_fkey
  FOREIGN KEY (campaign_id)
  REFERENCES public.campaigns(id)
  ON DELETE SET NULL;
