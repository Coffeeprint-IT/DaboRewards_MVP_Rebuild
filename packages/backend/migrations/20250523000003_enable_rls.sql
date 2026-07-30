-- =============================================================
-- Migration 003: Enable RLS and create policies
-- All tables use SECURITY INVOKER by default.
-- is_admin() uses SECURITY DEFINER to avoid recursion.
-- =============================================================

-- =============================================================
-- Helper: is current user an admin?
-- SECURITY DEFINER so it runs as the function owner (bypasses RLS
-- on the users table while evaluating the role check).
-- =============================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- =============================================================
-- Enable RLS on all tables
-- =============================================================
ALTER TABLE public.users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_locations     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prizes             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_batches         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_master          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_security        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_merchant_mapping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_entries   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_progress   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim_history      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spin_segments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spin_history       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_config      ENABLE ROW LEVEL SECURITY;

-- =============================================================
-- users
-- Consumer: read and update own row only (cannot self-elevate role).
-- Admin: full access.
-- =============================================================
CREATE POLICY users_consumer_select ON public.users
  FOR SELECT
  USING (id = auth.uid());

CREATE POLICY users_consumer_update ON public.users
  FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = 'consumer');

CREATE POLICY users_admin_all ON public.users
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- wallet
-- Consumer: read own wallet only. All writes via RPCs (SECURITY DEFINER).
-- Admin: read-only via policy; RPC handles writes.
-- =============================================================
CREATE POLICY wallet_consumer_select ON public.wallet
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY wallet_admin_select ON public.wallet
  FOR SELECT
  USING (public.is_admin());

-- =============================================================
-- merchants
-- Consumer: read active merchants only.
-- Admin: full access.
-- =============================================================
CREATE POLICY merchants_consumer_select ON public.merchants
  FOR SELECT
  USING (is_active = TRUE);

CREATE POLICY merchants_admin_all ON public.merchants
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- scan_locations
-- Consumer: read all locations (app filters by merchant activity).
-- Admin: full access.
-- =============================================================
CREATE POLICY scan_locations_consumer_select ON public.scan_locations
  FOR SELECT
  USING (TRUE);

CREATE POLICY scan_locations_admin_all ON public.scan_locations
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- prizes
-- Consumer: read active prizes only.
-- Admin: full access.
-- =============================================================
CREATE POLICY prizes_consumer_select ON public.prizes
  FOR SELECT
  USING (is_active = TRUE);

CREATE POLICY prizes_admin_all ON public.prizes
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- qr_batches
-- Consumer: no access.
-- Admin: full access.
-- =============================================================
CREATE POLICY qr_batches_admin_all ON public.qr_batches
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- qr_master
-- Consumer: SELECT only (needed for scan-flow code lookup).
--   No consumer INSERT/UPDATE/DELETE — claim_qr RPC only.
-- Admin: full access.
-- =============================================================
CREATE POLICY qr_master_consumer_select ON public.qr_master
  FOR SELECT
  USING (TRUE);

CREATE POLICY qr_master_admin_all ON public.qr_master
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- qr_security
-- Consumer: NO direct access. PIN validation via SECURITY DEFINER RPCs only.
-- Admin: full access.
-- =============================================================
CREATE POLICY qr_security_admin_all ON public.qr_security
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- qr_merchant_mapping
-- Consumer: read active mappings (reward preview in scan flow).
-- Admin: full access.
-- =============================================================
CREATE POLICY qr_merchant_mapping_consumer_select ON public.qr_merchant_mapping
  FOR SELECT
  USING (status = 'active');

CREATE POLICY qr_merchant_mapping_admin_all ON public.qr_merchant_mapping
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- campaigns
-- Consumer: read active campaigns only.
-- Admin: full access (drafts, completed, cancelled all visible).
-- =============================================================
CREATE POLICY campaigns_consumer_select ON public.campaigns
  FOR SELECT
  USING (status = 'active');

CREATE POLICY campaigns_admin_all ON public.campaigns
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- campaign_entries
-- Consumer: read own entries only. Writes via enter_campaign RPC.
-- Admin: full access.
-- =============================================================
CREATE POLICY campaign_entries_consumer_select ON public.campaign_entries
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY campaign_entries_admin_all ON public.campaign_entries
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- missions
-- Consumer: read active missions only.
-- Admin: full access.
-- =============================================================
CREATE POLICY missions_consumer_select ON public.missions
  FOR SELECT
  USING (is_active = TRUE);

CREATE POLICY missions_admin_all ON public.missions
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- mission_progress
-- Consumer: read own progress only. Writes via complete_mission RPC.
-- Admin: full access.
-- =============================================================
CREATE POLICY mission_progress_consumer_select ON public.mission_progress
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY mission_progress_admin_all ON public.mission_progress
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- claim_history
-- Consumer: read own history (immutable — no client writes ever).
-- Admin: full access.
-- =============================================================
CREATE POLICY claim_history_consumer_select ON public.claim_history
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY claim_history_admin_all ON public.claim_history
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- spin_segments
-- Consumer: read active segments (wheel display).
-- Admin: full access.
-- =============================================================
CREATE POLICY spin_segments_consumer_select ON public.spin_segments
  FOR SELECT
  USING (is_active = TRUE);

CREATE POLICY spin_segments_admin_all ON public.spin_segments
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- spin_history
-- Consumer: read own spin history only. Writes via spin_wheel RPC.
-- Admin: read-only (no admin mutations to spin history).
-- =============================================================
CREATE POLICY spin_history_consumer_select ON public.spin_history
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY spin_history_admin_select ON public.spin_history
  FOR SELECT
  USING (public.is_admin());

-- =============================================================
-- analytics
-- Consumer: no direct read or write. RPCs log via SECURITY DEFINER.
-- Admin: full access.
-- =============================================================
CREATE POLICY analytics_admin_all ON public.analytics
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- reports
-- Consumer: no access.
-- Admin: full access.
-- =============================================================
CREATE POLICY reports_admin_all ON public.reports
  FOR ALL
  USING (public.is_admin());

-- =============================================================
-- system_config
-- Consumer: no access.
-- Admin: full access.
-- =============================================================
CREATE POLICY system_config_admin_all ON public.system_config
  FOR ALL
  USING (public.is_admin());
