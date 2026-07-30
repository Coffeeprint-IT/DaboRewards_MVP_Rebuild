-- =============================================================================
-- Migration 022: Critical Fixes
--
-- 1. Extend campaign end_dates to 2027 (they were set in 2025, now expired)
-- 2. Set demo QR PIN on DABO-000001 so testers can use code+PIN: 457823
-- 3. Make sure campaigns have correct status + start_date
-- 4. Add/ensure prize RLS for admin direct write
-- 5. Add/ensure spin_segments admin write access
-- =============================================================================

-- ── 1. Extend campaign end_dates ──────────────────────────────────────────────
-- Push end_date + draw_date to 2027/2028 for any non-completed campaigns.
-- draw_date must be > end_date (constraint: campaigns_draw_after_end).
UPDATE public.campaigns
SET
  end_date   = '2027-12-31T23:59:59Z',
  draw_date  = '2028-01-15T00:00:00Z',
  start_date = COALESCE(start_date, now() - interval '30 days'),
  status     = 'active'
WHERE status NOT IN ('completed', 'cancelled');

-- ── 2. Set known demo QR PIN on DABO-000001 ───────────────────────────────────
-- PIN 457823 is non-weak (not sequential, not repeated digits)
-- Testers: enter code DABO-000001 + PIN 457823
UPDATE public.qr_security
SET
  pin                  = '457823',
  failed_attempt_count = 0,
  locked_until         = NULL
WHERE qr_code = 'DABO-000001';

-- ── 3. Ensure prizes table has RLS permitting admin INSERT/UPDATE ──────────────
-- Check: prize RLS should already exist from earlier migrations.
-- Add it if missing (idempotent).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'prizes'
      AND policyname = 'prizes_admin_all'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY prizes_admin_all ON public.prizes
        FOR ALL
        TO authenticated
        USING (public.is_admin())
        WITH CHECK (public.is_admin())
    $policy$;
  END IF;
END $$;

-- ── 4. Ensure spin_segments RLS allows admin INSERT/UPDATE/DELETE ──────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'spin_segments'
      AND policyname = 'spin_segments_admin_all'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY spin_segments_admin_all ON public.spin_segments
        FOR ALL
        TO authenticated
        USING (public.is_admin())
        WITH CHECK (public.is_admin())
    $policy$;
  END IF;
END $$;

-- ── 5. Ensure campaign_entries has created_at column (defensive) ──────────────
-- The services bug uses 'entered_at' but the column is 'created_at'.
-- This confirms the column exists with its correct name.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'campaign_entries'
      AND column_name  = 'created_at'
  ) THEN
    ALTER TABLE public.campaign_entries
      ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
  END IF;
END $$;

-- ── 6. Ensure qr_security admin read access ───────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'qr_security'
      AND policyname = 'qr_security_admin_read'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY qr_security_admin_read ON public.qr_security
        FOR SELECT
        TO authenticated
        USING (public.is_admin())
    $policy$;
  END IF;
END $$;
