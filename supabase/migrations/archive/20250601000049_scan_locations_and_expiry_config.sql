-- =============================================================
-- Migration 049: Expand scan_locations + reward expiry config
-- =============================================================

-- ── 1. Add missing outlet fields to scan_locations ───────────────────────────
ALTER TABLE public.scan_locations
  ADD COLUMN IF NOT EXISTS state             text,
  ADD COLUMN IF NOT EXISTS country           text NOT NULL DEFAULT 'Malaysia',
  ADD COLUMN IF NOT EXISTS phone             text,
  ADD COLUMN IF NOT EXISTS operating_hours   text;

-- ── 2. Add reward expiry configuration to reward_catalog ─────────────────────
ALTER TABLE public.reward_catalog
  ADD COLUMN IF NOT EXISTS expiry_type       text CHECK (expiry_type IN ('none', 'days_after_redemption', 'fixed_date'))
                                             DEFAULT 'days_after_redemption',
  ADD COLUMN IF NOT EXISTS expiry_days       integer CHECK (expiry_days IS NULL OR expiry_days > 0)
                                             DEFAULT 30,
  ADD COLUMN IF NOT EXISTS expiry_fixed_date timestamptz;
