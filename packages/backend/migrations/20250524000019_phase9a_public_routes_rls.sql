-- =============================================================================
-- Phase 9A: Public route RLS grants
-- =============================================================================
-- /campaigns (list) and /partners are now public pages (no auth required).
-- The existing RLS policies on campaigns and merchants already use non-role-
-- restricted USING clauses, so they cover anon automatically once SELECT is
-- granted.  This migration adds the table-level GRANTs that allow the
-- Supabase anon key to read active/public rows.
--
-- Scope:
--   campaigns  — SELECT on active rows  (status = 'active' — existing policy)
--   merchants  — SELECT on active rows  (is_active = TRUE  — existing policy)
--   prizes     — SELECT (prize details shown on public campaign cards)
-- =============================================================================

-- Allow the anon role to read from these tables
-- (RLS still applies — only active/public rows are visible)
GRANT SELECT ON public.campaigns TO anon;
GRANT SELECT ON public.merchants TO anon;
GRANT SELECT ON public.prizes    TO anon;

-- Also grant the RPC used by the public QR deep-link preview
-- (already exists from Phase 6, included here for documentation completeness)
-- GRANT EXECUTE ON FUNCTION preview_qr_with_pin(...) TO anon;
-- ↑ Already handled in Phase 6 migration — no need to re-grant.
