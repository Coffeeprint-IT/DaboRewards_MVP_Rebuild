-- =============================================================
-- Fix: QR Management export-status workflow. AdminQR persists the
-- batch export status via `qr_batches.metadata.export_status`, but
-- the column never existed → the UPDATE errored and Sent-to-Vendor /
-- Received could never be set (all batches stuck on "Pending Print").
-- Fix: add a nullable jsonb metadata column (additive, default {}).
-- =============================================================
ALTER TABLE public.qr_batches ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
