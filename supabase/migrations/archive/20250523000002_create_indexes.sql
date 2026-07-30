-- =============================================================
-- Migration 002: Indexes
-- Performance indexes for all high-frequency query patterns
-- =============================================================

-- =============================================================
-- users
-- =============================================================
CREATE INDEX idx_users_phone         ON public.users(phone);
CREATE INDEX idx_users_role          ON public.users(role);
CREATE INDEX idx_users_tier          ON public.users(tier);
CREATE INDEX idx_users_referred_by   ON public.users(referred_by);
-- referral_code already has a UNIQUE index from the constraint

-- =============================================================
-- wallet
-- =============================================================
-- user_id already has a UNIQUE index from the constraint

-- =============================================================
-- merchants
-- =============================================================
CREATE INDEX idx_merchants_is_active  ON public.merchants(is_active);
CREATE INDEX idx_merchants_category   ON public.merchants(category);

-- =============================================================
-- scan_locations
-- =============================================================
CREATE INDEX idx_scan_locations_merchant_id  ON public.scan_locations(merchant_id);
CREATE INDEX idx_scan_locations_city         ON public.scan_locations(city);

-- =============================================================
-- prizes
-- =============================================================
CREATE INDEX idx_prizes_is_active   ON public.prizes(is_active);
CREATE INDEX idx_prizes_category    ON public.prizes(category);

-- =============================================================
-- qr_batches
-- =============================================================
CREATE INDEX idx_qr_batches_generated_by  ON public.qr_batches(generated_by);
CREATE INDEX idx_qr_batches_status        ON public.qr_batches(generation_status);
CREATE INDEX idx_qr_batches_created_at    ON public.qr_batches(created_at DESC);

-- =============================================================
-- qr_master
-- =============================================================
-- code already has a UNIQUE index
CREATE INDEX idx_qr_master_batch_id   ON public.qr_master(batch_id);
CREATE INDEX idx_qr_master_is_used    ON public.qr_master(is_used);
CREATE INDEX idx_qr_master_used_by    ON public.qr_master(used_by);
CREATE INDEX idx_qr_master_created_at ON public.qr_master(created_at DESC);

-- =============================================================
-- qr_security
-- =============================================================
-- qr_code already has a UNIQUE index
-- Partial index: only rows that are currently locked (avoids scanning all rows per check)
CREATE INDEX idx_qr_security_locked
  ON public.qr_security(locked_until)
  WHERE locked_until IS NOT NULL;

CREATE INDEX idx_qr_security_failed_attempts
  ON public.qr_security(failed_attempt_count)
  WHERE failed_attempt_count > 0;

-- =============================================================
-- qr_merchant_mapping
-- =============================================================
-- qr_code already has a UNIQUE index
CREATE INDEX idx_qr_merchant_mapping_merchant_id  ON public.qr_merchant_mapping(merchant_id);
CREATE INDEX idx_qr_merchant_mapping_campaign_id  ON public.qr_merchant_mapping(campaign_id);
CREATE INDEX idx_qr_merchant_mapping_status       ON public.qr_merchant_mapping(status);

-- =============================================================
-- campaigns
-- =============================================================
CREATE INDEX idx_campaigns_status       ON public.campaigns(status);
CREATE INDEX idx_campaigns_merchant_id  ON public.campaigns(merchant_id);
CREATE INDEX idx_campaigns_prize_id     ON public.campaigns(prize_id);
CREATE INDEX idx_campaigns_dates        ON public.campaigns(start_date, end_date);
CREATE INDEX idx_campaigns_draw_date    ON public.campaigns(draw_date);

-- =============================================================
-- campaign_entries
-- =============================================================
CREATE INDEX idx_campaign_entries_campaign_id  ON public.campaign_entries(campaign_id);
CREATE INDEX idx_campaign_entries_user_id      ON public.campaign_entries(user_id);
-- Compound index for per-user ticket sum queries (cap enforcement in enter_campaign RPC)
CREATE INDEX idx_campaign_entries_user_campaign
  ON public.campaign_entries(campaign_id, user_id);

-- =============================================================
-- missions
-- =============================================================
CREATE INDEX idx_missions_type       ON public.missions(type);
CREATE INDEX idx_missions_is_active  ON public.missions(is_active);
CREATE INDEX idx_missions_dates      ON public.missions(valid_from, valid_until);

-- =============================================================
-- mission_progress
-- =============================================================
CREATE INDEX idx_mission_progress_mission_id  ON public.mission_progress(mission_id);
CREATE INDEX idx_mission_progress_user_id     ON public.mission_progress(user_id);

-- Compound index for period-keyed lookups (daily/weekly reset queries)
CREATE INDEX idx_mission_progress_user_mission_period
  ON public.mission_progress(mission_id, user_id, period_key);

-- Unique: one row per user/mission/period for non-null period keys (daily/weekly)
CREATE UNIQUE INDEX mission_progress_unique_period
  ON public.mission_progress(mission_id, user_id, period_key)
  WHERE period_key IS NOT NULL;

-- Unique: one row per user/mission for one-time missions (null period key)
CREATE UNIQUE INDEX mission_progress_unique_onetime
  ON public.mission_progress(mission_id, user_id)
  WHERE period_key IS NULL;

-- =============================================================
-- claim_history
-- =============================================================
CREATE INDEX idx_claim_history_user_id     ON public.claim_history(user_id);
CREATE INDEX idx_claim_history_qr_id       ON public.claim_history(qr_id);
CREATE INDEX idx_claim_history_merchant_id ON public.claim_history(merchant_id);
CREATE INDEX idx_claim_history_campaign_id ON public.claim_history(campaign_id);
CREATE INDEX idx_claim_history_claimed_at  ON public.claim_history(claimed_at DESC);

-- =============================================================
-- spin_segments
-- =============================================================
CREATE INDEX idx_spin_segments_is_active  ON public.spin_segments(is_active);

-- =============================================================
-- spin_history
-- =============================================================
CREATE INDEX idx_spin_history_user_id  ON public.spin_history(user_id);
CREATE INDEX idx_spin_history_spun_at  ON public.spin_history(spun_at DESC);

-- =============================================================
-- analytics
-- =============================================================
CREATE INDEX idx_analytics_event_type  ON public.analytics(event_type);
CREATE INDEX idx_analytics_user_id     ON public.analytics(user_id);
CREATE INDEX idx_analytics_created_at  ON public.analytics(created_at DESC);
-- Compound for dashboard stat queries (type + time range)
CREATE INDEX idx_analytics_event_time
  ON public.analytics(event_type, created_at DESC);

-- =============================================================
-- reports
-- =============================================================
CREATE INDEX idx_reports_generated_by  ON public.reports(generated_by);
CREATE INDEX idx_reports_report_type   ON public.reports(report_type);
CREATE INDEX idx_reports_created_at    ON public.reports(created_at DESC);
