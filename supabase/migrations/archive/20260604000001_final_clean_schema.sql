-- DABORewards — FINAL CLEAN SCHEMA
-- Single migration that replaces all previous migrations.
-- All 13 prior migration patches are merged and corrected here.
-- Run on a fresh Supabase project: supabase db push
--
-- Fixes applied vs original consolidated schema:
--   1. analytics.user_id FK: ON DELETE CASCADE (was SET NULL — left orphans)
--   2. scan_history.user_id FK: ON DELETE CASCADE (same)
--   3. analytics event_type CHECK: added 'daily_claim' + 'reward_redemption'
--   4. reward_redemptions.status CHECK: fixed to ('active','used','expired','cancelled')
--      and DEFAULT 'active' (was 'pending' which no code ever inserted)
--   5. qr_batches: added csv_data column (used by generate_qr_export)
--   6. missions: removed duplicate ALTER TABLE for is_repeatable + reset_strategy
--   7. get_tier_multiplier: reads from tiers table (was hardcoded CASE)
--   8. get_tier_for_stamps: new helper (reads tier slug from tiers table)
--   9. admin_adjust_wallet: uses get_tier_for_stamps, syncs total_stamps + tier
--  10. admin_reset_wallet: now resets total_stamps + current_stamp_progress + tier
--  11. claim_daily_streak: logs 'daily_claim' analytics (was invisible in Notifications)
--  12. increment_mission_progress Part 2: explicit SELECT→INSERT/UPDATE instead of
--      ON CONFLICT with partial-index predicate (reliable across all deploy states)
--  13. get_qr_batch_export_page: new RPC for paginated batch export (Edge Function)
--  14. generate_qr_export: new RPC — builds CSV in Postgres, signals Edge Function
--
-- After push, manually set in system_config:
--   service_role_key       → your Supabase service role key
--   edge_function_base_url → https://<project-ref>.supabase.co/functions/v1
--   qr_base_url            → https://app.daborewards.com (or your consumer URL)


-- =============================================================
-- EXTENSIONS
-- =============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- =============================================================
-- SHARED TRIGGER FUNCTIONS
-- =============================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

-- =============================================================
-- TABLES
-- =============================================================

CREATE TABLE IF NOT EXISTS public.users (
  id                      uuid         PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name               text         NOT NULL,
  phone                   text         NOT NULL,
  email                   text,
  avatar_url              text,
  role                    text         NOT NULL
                                         CHECK (role IN ('consumer', 'admin')),
  tier                    text         NOT NULL DEFAULT 'rookie'
                                         CHECK (tier IN ('rookie', 'scout', 'captain', 'elite')),
  total_stamps            integer      NOT NULL DEFAULT 0
                                         CHECK (total_stamps >= 0),
  current_stamp_progress  integer      NOT NULL DEFAULT 0
                                         CHECK (current_stamp_progress >= 0),
  referral_code           text         UNIQUE,
  referred_by             uuid         REFERENCES public.users(id) ON DELETE SET NULL,
  welcome_ticket_claimed  boolean      NOT NULL DEFAULT FALSE,
  created_at              timestamptz  NOT NULL DEFAULT now(),
  updated_at              timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.wallet (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  points      integer     NOT NULL DEFAULT 0 CHECK (points >= 0),
  tokens      numeric(10,2) NOT NULL DEFAULT 0 CHECK (tokens >= 0),
  tickets     integer     NOT NULL DEFAULT 0 CHECK (tickets >= 0),
  stamps      integer     NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.merchants (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  category    text        NOT NULL,
  logo_url    text,
  is_active   boolean     NOT NULL DEFAULT TRUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scan_locations (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  uuid        NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  name         text        NOT NULL,
  address      text        NOT NULL,
  city         text        NOT NULL,
  latitude     numeric,
  longitude    numeric,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prizes (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  description      text,
  image_url        text,
  category         text        NOT NULL,
  value            numeric     NOT NULL CHECK (value >= 0),
  stock_total      integer     NOT NULL CHECK (stock_total >= 0),
  stock_remaining  integer     NOT NULL CHECK (stock_remaining >= 0),
  is_active        boolean     NOT NULL DEFAULT TRUE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prizes_stock_remaining_leq_total
    CHECK (stock_remaining <= stock_total)
);

CREATE TABLE IF NOT EXISTS public.qr_batches (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  size                     integer     NOT NULL,
  generated_by             uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  start_sequence           integer     NOT NULL CHECK (start_sequence > 0),
  end_sequence             integer     NOT NULL CHECK (end_sequence > 0),
  generation_status        text        NOT NULL DEFAULT 'pending'
                                         CHECK (generation_status IN ('pending', 'generating', 'complete', 'failed')),
  png_zip_url              text,
  svg_zip_url              text,
  csv_url                  text,
  generation_started_at    timestamptz,
  generation_completed_at  timestamptz,
  error_message            text,
  csv_data                 text,
  created_at               timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qr_master (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code        text        NOT NULL UNIQUE
                            CHECK (code ~ '^DABO-([0-9]{6}|[0-9]{4}-[0-9]{4})$'),
  batch_id    uuid        REFERENCES public.qr_batches(id) ON DELETE SET NULL,
  is_used     boolean     NOT NULL DEFAULT FALSE,
  used_by     uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  used_at     timestamptz,
  expires_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT qr_master_used_fields_consistent
    CHECK (
      (is_used = FALSE AND used_by IS NULL AND used_at IS NULL)
      OR
      (is_used = TRUE AND used_by IS NOT NULL AND used_at IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS public.qr_security (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_code               text        NOT NULL UNIQUE
                                      REFERENCES public.qr_master(code) ON DELETE CASCADE,
  pin                   text        NOT NULL
                                      CHECK (pin ~ '^[0-9]{6}$'),
  failed_attempt_count  integer     NOT NULL DEFAULT 0
                                      CHECK (failed_attempt_count >= 0),
  last_attempt_at       timestamptz,
  locked_until          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.campaigns (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  title                 text        NOT NULL,
  description           text,
  banner_url            text,
  merchant_id           uuid        REFERENCES public.merchants(id) ON DELETE SET NULL,
  prize_id              uuid        NOT NULL REFERENCES public.prizes(id) ON DELETE RESTRICT,
  start_date            timestamptz NOT NULL,
  end_date              timestamptz NOT NULL,
  draw_date             timestamptz NOT NULL,
  status                text        NOT NULL
                                      CHECK (status IN ('draft', 'active', 'completed', 'cancelled')),
  max_tickets_per_user  integer     NOT NULL CHECK (max_tickets_per_user > 0),
  winner_user_id        uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campaigns_end_after_start
    CHECK (end_date > start_date),
  CONSTRAINT campaigns_draw_after_end
    CHECK (draw_date >= end_date)
);

CREATE TABLE IF NOT EXISTS public.missions (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  title          text        NOT NULL,
  description    text,
  type           text        NOT NULL
                               CHECK (type IN ('daily', 'weekly', 'referral', 'campaign', 'partner', 'one_time', 'campaign_repeatable')),
  action_type    text        NOT NULL
                               CHECK (action_type IN ('scan_qr', 'spin_wheel', 'refer_user', 'enter_campaign', 'partner_visit')),
  action_count   integer     NOT NULL CHECK (action_count > 0),
  reward_type    text        NOT NULL
                               CHECK (reward_type IN ('points', 'tokens', 'tickets')),
  reward_amount  integer     NOT NULL CHECK (reward_amount > 0),
  is_active      boolean     NOT NULL DEFAULT TRUE,
  valid_from     timestamptz,
  valid_until    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT missions_valid_until_after_from
    CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until > valid_from)
);

CREATE TABLE IF NOT EXISTS public.mission_conditions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id   uuid        NOT NULL REFERENCES public.missions(id) ON DELETE CASCADE,
  action_type  text        NOT NULL
                             CHECK (action_type IN (
                               'scan_qr', 'spin_wheel', 'refer_user',
                               'enter_campaign', 'partner_visit'
                             )),
  action_count integer     NOT NULL CHECK (action_count > 0),
  sort_order   integer     NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.claim_history (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  qr_id            uuid        NOT NULL REFERENCES public.qr_master(id) ON DELETE RESTRICT,
  merchant_id      uuid        REFERENCES public.merchants(id) ON DELETE SET NULL,
  location_id      uuid        REFERENCES public.scan_locations(id) ON DELETE SET NULL,
  campaign_id      uuid        REFERENCES public.campaigns(id) ON DELETE SET NULL,
  tokens_earned    numeric(10,2) NOT NULL DEFAULT 0 CHECK (tokens_earned >= 0),
  stamps_earned    integer     NOT NULL DEFAULT 1
                                 CHECK (stamps_earned = 1),
  tier_multiplier  numeric     NOT NULL DEFAULT 1.0
                                 CHECK (tier_multiplier > 0),
  claimed_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.campaign_entries (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id   uuid        NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id       uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tickets_used  integer     NOT NULL CHECK (tickets_used > 0),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mission_progress (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id    uuid        NOT NULL REFERENCES public.missions(id) ON DELETE CASCADE,
  user_id       uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  progress      integer     NOT NULL DEFAULT 0 CHECK (progress >= 0),
  completed     boolean     NOT NULL DEFAULT FALSE,
  completed_at  timestamptz,
  period_key    text,
  CONSTRAINT mission_progress_completion_consistent
    CHECK (
      (completed = FALSE AND completed_at IS NULL)
      OR
      (completed = TRUE AND completed_at IS NOT NULL)
    )
);

CREATE TABLE IF NOT EXISTS public.mission_condition_progress (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id   uuid        NOT NULL REFERENCES public.missions(id) ON DELETE CASCADE,
  condition_id uuid        NOT NULL REFERENCES public.mission_conditions(id) ON DELETE CASCADE,
  user_id      uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  progress     integer     NOT NULL DEFAULT 0 CHECK (progress >= 0),
  completed    boolean     NOT NULL DEFAULT FALSE,
  period_key   text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.spin_segments (
  id             uuid     PRIMARY KEY DEFAULT gen_random_uuid(),
  label          text     NOT NULL,
  reward_type    text     NOT NULL
                            CHECK (reward_type IN ('points', 'tokens', 'tickets')),
  reward_amount  integer  NOT NULL CHECK (reward_amount > 0),
  weight         integer  NOT NULL CHECK (weight > 0),
  is_active      boolean  NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.spin_history (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tokens_spent   integer     NOT NULL DEFAULT 1 CHECK (tokens_spent > 0),
  reward_type    text        NOT NULL
                               CHECK (reward_type IN ('points', 'tokens', 'tickets')),
  reward_amount  integer     NOT NULL CHECK (reward_amount > 0),
  spun_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.analytics (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type  text        NOT NULL
                            CHECK (event_type IN (
                              'qr_claim', 'spin', 'mission_complete',
                              'campaign_entry', 'referral', 'login',
                              'daily_claim', 'reward_redemption'
                            )),
  user_id     uuid        REFERENCES public.users(id) ON DELETE CASCADE,
  metadata    jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reports (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type   text        NOT NULL
                              CHECK (report_type IN ('user', 'scan', 'campaign', 'revenue', 'custom')),
  generated_by  uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  file_url      text,
  parameters    jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qr_merchant_mapping (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_code       text        NOT NULL UNIQUE
                              REFERENCES public.qr_master(code) ON DELETE CASCADE,
  merchant_id   uuid        NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
  campaign_id   uuid        REFERENCES public.campaigns(id) ON DELETE SET NULL,
  token_reward  integer     NOT NULL DEFAULT 1 CHECK (token_reward >= 0),
  stamp_reward  integer     NOT NULL DEFAULT 1 CHECK (stamp_reward = 1),
  status        text        NOT NULL DEFAULT 'active'
                              CHECK (status IN ('active', 'inactive')),
  imported_at   timestamptz NOT NULL DEFAULT now(),
  imported_by   uuid        REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.system_config (
  key          text        PRIMARY KEY,
  value        text        NOT NULL,
  description  text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reward_catalog (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  description      text,
  image_url        text,
  category         text        DEFAULT 'voucher',
  points_required  integer     NOT NULL DEFAULT 500,
  stock_total      integer     NOT NULL DEFAULT 100,
  stock_remaining  integer     NOT NULL DEFAULT 100,
  is_active        boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reward_redemptions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES public.wallet(user_id) ON DELETE CASCADE,
  reward_id    uuid        NOT NULL REFERENCES public.reward_catalog(id) ON DELETE RESTRICT,
  points_spent integer     NOT NULL,
  status       text        NOT NULL DEFAULT 'active'
                               CHECK (status IN ('active', 'used', 'expired', 'cancelled')),
  redeemed_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sponsored_ads (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id    uuid        REFERENCES public.merchants(id) ON DELETE SET NULL,
  title          text        NOT NULL,
  subtitle       text,
  banner_url     text,
  logo_url       text,
  cta_text       text        DEFAULT 'Visit Now',
  cta_url        text,
  bg_color_from  text        DEFAULT '#FEBF46',
  bg_color_to    text        DEFAULT '#F59E0B',
  display_order  integer     DEFAULT 0,
  is_active      boolean     NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.daily_streaks (
  user_id         uuid        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  current_streak  integer     NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak  integer     NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  last_claim_date date,
  total_days      integer     NOT NULL DEFAULT 0 CHECK (total_days >= 0),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scan_history (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid        REFERENCES public.users(id) ON DELETE CASCADE,
  qr_serial             text        NOT NULL,
  merchant_id           uuid        REFERENCES public.merchants(id) ON DELETE SET NULL,
  merchant_name         text,
  campaign_id           uuid        REFERENCES public.campaigns(id) ON DELETE SET NULL,
  campaign_title        text,
  token_reward          integer     NOT NULL DEFAULT 0,
  stamp_reward          integer     NOT NULL DEFAULT 0,
  -- Location
  location_source       text        CHECK (location_source IN ('gps','approx','merchant_only','none')),
  lat                   double precision,
  lng                   double precision,
  accuracy              double precision,   -- GPS accuracy in metres
  city                  text,
  state                 text,
  country               text,
  location_captured_at  timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sheet_sync_config (
  id                          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Google Sheet identification
  sheet_id                    text        NOT NULL,                        -- from URL: /spreadsheets/d/{SHEET_ID}/
  sheet_range                 text        NOT NULL DEFAULT 'Sheet1!A:F',   -- A1 notation, headers in row 1
  -- Schedule
  is_auto_sync                boolean     NOT NULL DEFAULT FALSE,
  auto_sync_interval_minutes  integer     NOT NULL DEFAULT 60
                                            CHECK (auto_sync_interval_minutes >= 5),
  -- Last sync result (denormalised for quick display)
  last_sync_at                timestamptz,
  last_sync_status            text        CHECK (last_sync_status IN ('pending','running','success','partial','failed')),
  last_sync_rows_total        integer,
  last_sync_rows_inserted     integer,
  last_sync_rows_updated      integer,
  last_sync_rows_skipped      integer,
  last_sync_error_count       integer,
  -- Audit
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tiers (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL UNIQUE,
  slug             text        NOT NULL UNIQUE
                                CHECK (slug IN ('rookie', 'scout', 'captain', 'elite')),
  min_stamps       integer     NOT NULL CHECK (min_stamps >= 0),
  token_multiplier numeric     NOT NULL DEFAULT 1.0 CHECK (token_multiplier > 0),
  description      text,
  benefits         text[]      NOT NULL DEFAULT '{}',
  icon             text        NOT NULL DEFAULT '🌱',
  color_hex        text        NOT NULL DEFAULT '#9A9A9A',
  sort_order       integer     NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.outlet_zones (
  id            uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id   uuid         NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  label         text         NOT NULL,         -- e.g. "Ayam Gepuk - Bangsar"
  centroid_lat  double precision,
  centroid_lng  double precision,
  radius_m      integer,                       -- inferred radius in metres
  scan_count    integer      NOT NULL DEFAULT 0,
  inferred_at   timestamptz,
  created_at    timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sheet_sync_log (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id      uuid        NOT NULL REFERENCES public.sheet_sync_config(id) ON DELETE CASCADE,
  triggered_by   text        NOT NULL DEFAULT 'manual'
                               CHECK (triggered_by IN ('manual', 'auto', 'system')),
  started_at     timestamptz NOT NULL DEFAULT now(),
  completed_at   timestamptz,
  status         text        CHECK (status IN ('running','success','partial','failed')),
  rows_total     integer     NOT NULL DEFAULT 0,
  rows_inserted  integer     NOT NULL DEFAULT 0,
  rows_updated   integer     NOT NULL DEFAULT 0,
  rows_skipped   integer     NOT NULL DEFAULT 0,
  error_count    integer     NOT NULL DEFAULT 0,
  -- JSON array of { row_index, serial, error } objects
  errors         jsonb
);

CREATE TABLE IF NOT EXISTS public.referrals (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id      uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referred_user_id uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referral_code    text        NOT NULL,
  status           text        NOT NULL DEFAULT 'pending'
                               CHECK (status IN ('pending','rewarded','expired')),
  referrer_rewarded boolean    NOT NULL DEFAULT false,
  new_user_rewarded boolean    NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referred_user_id)
);

CREATE TABLE IF NOT EXISTS public.campaign_prizes (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id    uuid        NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  prize_id       uuid        NOT NULL REFERENCES public.prizes(id) ON DELETE RESTRICT,
  rank_label     text        NOT NULL DEFAULT 'Grand Prize'
                               CHECK (rank_label IN (
                                 'Grand Prize', '1st Prize', '2nd Prize',
                                 '3rd Prize', 'Consolation Prize', 'Special Prize'
                               )),
  sort_order     integer     NOT NULL DEFAULT 1,
  quantity       integer     NOT NULL DEFAULT 1 CHECK (quantity > 0),
  winners_count  integer     NOT NULL DEFAULT 0 CHECK (winners_count >= 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referral_config (
  id                     integer     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled                boolean     NOT NULL DEFAULT true,
  referrer_points        integer     NOT NULL DEFAULT 100,
  referrer_tokens        integer     NOT NULL DEFAULT 0,
  referrer_tickets       integer     NOT NULL DEFAULT 0,
  referrer_stamps        integer     NOT NULL DEFAULT 0,
  referee_points         integer     NOT NULL DEFAULT 50,
  referee_tokens         integer     NOT NULL DEFAULT 0,
  referee_tickets        integer     NOT NULL DEFAULT 0,
  referee_stamps         integer     NOT NULL DEFAULT 0,
  max_referrals_per_user integer,                 -- NULL = unlimited
  daily_referral_limit   integer,                 -- NULL = unlimited
  updated_at             timestamptz NOT NULL DEFAULT now()
);


-- =============================================================
-- ALTER TABLE — ADDITIONAL COLUMNS
-- =============================================================

-- Columns added across migrations. All use IF NOT EXISTS — safe on fresh DB.
-- On an existing DB these are no-ops where columns already exist.

ALTER TABLE public.missions ADD COLUMN IF NOT EXISTS is_repeatable boolean NOT NULL DEFAULT FALSE, ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.campaigns(id) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS reset_strategy text CHECK (reset_strategy IN ('daily','weekly','campaign','manual'));
ALTER TABLE public.missions ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.merchants ADD COLUMN IF NOT EXISTS description text, ADD COLUMN IF NOT EXISTS address text, ADD COLUMN IF NOT EXISTS phone text, ADD COLUMN IF NOT EXISTS website text;
ALTER TABLE public.merchants ADD COLUMN IF NOT EXISTS banner_url text;
ALTER TABLE public.campaign_entries ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT FALSE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS first_name text, ADD COLUMN IF NOT EXISTS last_name text, ADD COLUMN IF NOT EXISTS date_of_birth date, ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS address_line1 text, ADD COLUMN IF NOT EXISTS address_line2 text, ADD COLUMN IF NOT EXISTS postcode text, ADD COLUMN IF NOT EXISTS city text, ADD COLUMN IF NOT EXISTS state text, ADD COLUMN IF NOT EXISTS country text DEFAULT 'Malaysia';
ALTER TABLE public.spin_segments ADD COLUMN IF NOT EXISTS color text DEFAULT '#9A4EF9';
ALTER TABLE public.spin_segments ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS thumbnail_url text;
ALTER TABLE public.claim_history ADD COLUMN IF NOT EXISTS base_token_reward integer NOT NULL DEFAULT 1 CHECK (base_token_reward >= 0);
ALTER TABLE public.reward_redemptions ADD COLUMN IF NOT EXISTS expires_at timestamptz, ADD COLUMN IF NOT EXISTS used_at timestamptz;
ALTER TABLE public.reward_redemptions ADD COLUMN IF NOT EXISTS redemption_code text, ADD COLUMN IF NOT EXISTS used_by uuid REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.scan_locations ADD COLUMN IF NOT EXISTS state text, ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT 'Malaysia', ADD COLUMN IF NOT EXISTS phone text, ADD COLUMN IF NOT EXISTS operating_hours text;
ALTER TABLE public.reward_catalog ADD COLUMN IF NOT EXISTS expiry_type text CHECK (expiry_type IN ('none', 'days_after_redemption', 'fixed_date')) DEFAULT 'days_after_redemption', ADD COLUMN IF NOT EXISTS expiry_days integer CHECK (expiry_days IS NULL OR expiry_days > 0) DEFAULT 30, ADD COLUMN IF NOT EXISTS expiry_fixed_date timestamptz;
ALTER TABLE public.qr_batches ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants(id) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS excel_url text;


-- =============================================================
-- ROW LEVEL SECURITY — ENABLE
-- =============================================================

ALTER TABLE public.analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_prizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_streaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_condition_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_conditions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outlet_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_merchant_mapping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_security ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_sync_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_sync_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spin_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spin_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsored_ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet ENABLE ROW LEVEL SECURITY;


-- =============================================================
-- ROW LEVEL SECURITY — POLICIES
-- =============================================================

DROP POLICY IF EXISTS analytics_admin_all ON public.analytics;
CREATE POLICY analytics_admin_all ON public.analytics
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS analytics_consumer_select ON public.analytics;
CREATE POLICY analytics_consumer_select ON public.analytics
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS campaign_entries_admin_all ON public.campaign_entries;
CREATE POLICY campaign_entries_admin_all ON public.campaign_entries
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS campaign_entries_consumer_select ON public.campaign_entries;
CREATE POLICY campaign_entries_consumer_select ON public.campaign_entries
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS campaign_prizes_admin_all ON public.campaign_prizes;
CREATE POLICY campaign_prizes_admin_all
  ON public.campaign_prizes FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS campaign_prizes_select_all ON public.campaign_prizes;
CREATE POLICY campaign_prizes_select_all
  ON public.campaign_prizes FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS campaigns_admin_all ON public.campaigns;
CREATE POLICY campaigns_admin_all ON public.campaigns
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS campaigns_consumer_select ON public.campaigns;
CREATE POLICY campaigns_consumer_select ON public.campaigns
  FOR SELECT
  USING (status = 'active');

DROP POLICY IF EXISTS claim_history_admin_all ON public.claim_history;
CREATE POLICY claim_history_admin_all ON public.claim_history
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS claim_history_consumer_select ON public.claim_history;
CREATE POLICY claim_history_consumer_select ON public.claim_history
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS mc_admin_all ON public.mission_conditions;
CREATE POLICY mc_admin_all ON public.mission_conditions
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS mc_consumer_select ON public.mission_conditions;
CREATE POLICY mc_consumer_select ON public.mission_conditions
  FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS mcp_admin_all ON public.mission_condition_progress;
CREATE POLICY mcp_admin_all ON public.mission_condition_progress
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS mcp_consumer_select ON public.mission_condition_progress;
CREATE POLICY mcp_consumer_select ON public.mission_condition_progress
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS merchants_admin_all ON public.merchants;
CREATE POLICY merchants_admin_all ON public.merchants
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS merchants_consumer_select ON public.merchants;
CREATE POLICY merchants_consumer_select ON public.merchants
  FOR SELECT
  USING (is_active = TRUE);

DROP POLICY IF EXISTS mission_progress_admin_all ON public.mission_progress;
CREATE POLICY mission_progress_admin_all ON public.mission_progress
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS mission_progress_consumer_select ON public.mission_progress;
CREATE POLICY mission_progress_consumer_select ON public.mission_progress
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS missions_admin_all ON public.missions;
CREATE POLICY missions_admin_all ON public.missions
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS missions_consumer_select ON public.missions;
CREATE POLICY missions_consumer_select ON public.missions
  FOR SELECT
  USING (is_active = TRUE);

DROP POLICY IF EXISTS outlet_zones_admin_all ON public.outlet_zones;
CREATE POLICY outlet_zones_admin_all ON public.outlet_zones
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS outlet_zones_authenticated_select ON public.outlet_zones;
CREATE POLICY outlet_zones_authenticated_select ON public.outlet_zones
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS prizes_admin_all ON public.prizes;
CREATE POLICY prizes_admin_all ON public.prizes
        FOR ALL
        TO authenticated
        USING (public.is_admin())
        WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS prizes_consumer_select ON public.prizes;
CREATE POLICY prizes_consumer_select ON public.prizes
  FOR SELECT
  USING (is_active = TRUE);

DROP POLICY IF EXISTS qr_batches_admin_all ON public.qr_batches;
CREATE POLICY qr_batches_admin_all ON public.qr_batches
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS qr_master_admin_all ON public.qr_master;
CREATE POLICY qr_master_admin_all ON public.qr_master
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS qr_master_consumer_select ON public.qr_master;
CREATE POLICY qr_master_consumer_select ON public.qr_master
  FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS qr_merchant_mapping_admin_all ON public.qr_merchant_mapping;
CREATE POLICY qr_merchant_mapping_admin_all ON public.qr_merchant_mapping
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS qr_merchant_mapping_consumer_select ON public.qr_merchant_mapping;
CREATE POLICY qr_merchant_mapping_consumer_select ON public.qr_merchant_mapping
  FOR SELECT
  USING (status = 'active');

DROP POLICY IF EXISTS qr_security_admin_all ON public.qr_security;
CREATE POLICY qr_security_admin_all ON public.qr_security
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS qr_security_admin_read ON public.qr_security;
CREATE POLICY qr_security_admin_read ON public.qr_security
        FOR SELECT
        TO authenticated
        USING (public.is_admin());

DROP POLICY IF EXISTS referrals_admin_all ON public.referrals;
CREATE POLICY referrals_admin_all ON public.referrals FOR ALL TO authenticated
      USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS referrals_own_read ON public.referrals;
CREATE POLICY referrals_own_read ON public.referrals FOR SELECT TO authenticated
      USING (referrer_id = auth.uid() OR referred_user_id = auth.uid());

DROP POLICY IF EXISTS reports_admin_all ON public.reports;
CREATE POLICY reports_admin_all ON public.reports
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS reward_catalog_admin_all ON public.reward_catalog;
CREATE POLICY reward_catalog_admin_all ON public.reward_catalog FOR ALL TO authenticated
      USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS reward_catalog_public_read ON public.reward_catalog;
CREATE POLICY reward_catalog_public_read ON public.reward_catalog FOR SELECT USING (is_active = true);

DROP POLICY IF EXISTS reward_redemptions_admin_all ON public.reward_redemptions;
CREATE POLICY reward_redemptions_admin_all
  ON public.reward_redemptions FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS reward_redemptions_user_select ON public.reward_redemptions;
CREATE POLICY reward_redemptions_user_select
  ON public.reward_redemptions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS scan_history_admin_all ON public.scan_history;
CREATE POLICY scan_history_admin_all ON public.scan_history
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS scan_history_consumer_insert ON public.scan_history;
CREATE POLICY scan_history_consumer_insert ON public.scan_history
  FOR INSERT WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS scan_history_consumer_select ON public.scan_history;
CREATE POLICY scan_history_consumer_select ON public.scan_history
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS scan_locations_admin_all ON public.scan_locations;
CREATE POLICY scan_locations_admin_all ON public.scan_locations
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS scan_locations_consumer_select ON public.scan_locations;
CREATE POLICY scan_locations_consumer_select ON public.scan_locations
  FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS sheet_sync_config_admin ON public.sheet_sync_config;
CREATE POLICY sheet_sync_config_admin ON public.sheet_sync_config
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS sheet_sync_log_admin ON public.sheet_sync_log;
CREATE POLICY sheet_sync_log_admin ON public.sheet_sync_log
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS spin_history_admin_select ON public.spin_history;
CREATE POLICY spin_history_admin_select ON public.spin_history
  FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS spin_history_consumer_select ON public.spin_history;
CREATE POLICY spin_history_consumer_select ON public.spin_history
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS spin_segments_admin_all ON public.spin_segments;
CREATE POLICY spin_segments_admin_all ON public.spin_segments
        FOR ALL
        TO authenticated
        USING (public.is_admin())
        WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS spin_segments_consumer_select ON public.spin_segments;
CREATE POLICY spin_segments_consumer_select ON public.spin_segments
  FOR SELECT
  USING (is_active = TRUE);

DROP POLICY IF EXISTS sponsored_ads_admin_all ON public.sponsored_ads;
CREATE POLICY sponsored_ads_admin_all ON public.sponsored_ads FOR ALL TO authenticated
      USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS sponsored_ads_public_read ON public.sponsored_ads;
CREATE POLICY sponsored_ads_public_read ON public.sponsored_ads FOR SELECT USING (is_active = true);

DROP POLICY IF EXISTS streak_admin_all ON public.daily_streaks;
CREATE POLICY streak_admin_all ON public.daily_streaks
  FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS streak_consumer_select ON public.daily_streaks;
CREATE POLICY streak_consumer_select ON public.daily_streaks
  FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS system_config_admin_all ON public.system_config;
CREATE POLICY system_config_admin_all ON public.system_config
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS tiers_admin_all ON public.tiers;
CREATE POLICY tiers_admin_all    ON public.tiers FOR ALL    USING (public.is_admin());

DROP POLICY IF EXISTS tiers_public_read ON public.tiers;
CREATE POLICY tiers_public_read  ON public.tiers FOR SELECT USING (true);

DROP POLICY IF EXISTS users_admin_all ON public.users;
CREATE POLICY users_admin_all ON public.users
  FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS users_consumer_select ON public.users;
CREATE POLICY users_consumer_select ON public.users
  FOR SELECT
  USING (id = auth.uid());

DROP POLICY IF EXISTS users_consumer_update ON public.users;
CREATE POLICY users_consumer_update ON public.users
  FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = 'consumer');

DROP POLICY IF EXISTS wallet_admin_select ON public.wallet;
CREATE POLICY wallet_admin_select ON public.wallet
  FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS wallet_consumer_select ON public.wallet;
CREATE POLICY wallet_consumer_select ON public.wallet
  FOR SELECT
  USING (user_id = auth.uid());


-- =============================================================
-- INDEXES
-- =============================================================

CREATE INDEX IF NOT EXISTS idx_analytics_created_at  ON public.analytics(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_event_time
  ON public.analytics(event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_event_type  ON public.analytics(event_type);

CREATE INDEX IF NOT EXISTS idx_analytics_user_id     ON public.analytics(user_id);

CREATE INDEX IF NOT EXISTS idx_campaign_entries_campaign_id  ON public.campaign_entries(campaign_id);

CREATE INDEX IF NOT EXISTS idx_campaign_entries_user_campaign
  ON public.campaign_entries(campaign_id, user_id);

CREATE INDEX IF NOT EXISTS idx_campaign_entries_user_id      ON public.campaign_entries(user_id);

CREATE INDEX IF NOT EXISTS idx_campaigns_dates        ON public.campaigns(start_date, end_date);

CREATE INDEX IF NOT EXISTS idx_campaigns_draw_date    ON public.campaigns(draw_date);

CREATE INDEX IF NOT EXISTS idx_campaigns_merchant_id  ON public.campaigns(merchant_id);

CREATE INDEX IF NOT EXISTS idx_campaigns_prize_id     ON public.campaigns(prize_id);

CREATE INDEX IF NOT EXISTS idx_campaigns_status       ON public.campaigns(status);

CREATE INDEX IF NOT EXISTS idx_claim_history_campaign_id ON public.claim_history(campaign_id);

CREATE INDEX IF NOT EXISTS idx_claim_history_claimed_at  ON public.claim_history(claimed_at DESC);

CREATE INDEX IF NOT EXISTS idx_claim_history_merchant_id ON public.claim_history(merchant_id);

CREATE INDEX IF NOT EXISTS idx_claim_history_qr_id       ON public.claim_history(qr_id);

CREATE INDEX IF NOT EXISTS idx_claim_history_user_id     ON public.claim_history(user_id);

CREATE INDEX IF NOT EXISTS idx_mcp_user_mission
  ON public.mission_condition_progress(user_id, mission_id);

CREATE INDEX IF NOT EXISTS idx_merchants_category   ON public.merchants(category);

CREATE INDEX IF NOT EXISTS idx_merchants_is_active  ON public.merchants(is_active);

CREATE INDEX IF NOT EXISTS idx_mission_conditions_action_type
  ON public.mission_conditions(action_type);

CREATE INDEX IF NOT EXISTS idx_mission_conditions_mission_id
  ON public.mission_conditions(mission_id);

CREATE INDEX IF NOT EXISTS idx_mission_progress_mission_id  ON public.mission_progress(mission_id);

CREATE INDEX IF NOT EXISTS idx_mission_progress_user_id     ON public.mission_progress(user_id);

CREATE INDEX IF NOT EXISTS idx_mission_progress_user_mission_period
  ON public.mission_progress(mission_id, user_id, period_key);

CREATE INDEX IF NOT EXISTS idx_missions_dates      ON public.missions(valid_from, valid_until);

CREATE INDEX IF NOT EXISTS idx_missions_is_active  ON public.missions(is_active);

CREATE INDEX IF NOT EXISTS idx_missions_type       ON public.missions(type);

CREATE INDEX IF NOT EXISTS idx_outlet_zones_merchant_id ON public.outlet_zones (merchant_id);

CREATE INDEX IF NOT EXISTS idx_prizes_category    ON public.prizes(category);

CREATE INDEX IF NOT EXISTS idx_prizes_is_active   ON public.prizes(is_active);

CREATE INDEX IF NOT EXISTS idx_qr_batches_created_at    ON public.qr_batches(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_qr_batches_generated_by  ON public.qr_batches(generated_by);

CREATE INDEX IF NOT EXISTS idx_qr_batches_status        ON public.qr_batches(generation_status);

CREATE INDEX IF NOT EXISTS idx_qr_master_batch_id   ON public.qr_master(batch_id);

CREATE INDEX IF NOT EXISTS idx_qr_master_created_at ON public.qr_master(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_qr_master_is_used    ON public.qr_master(is_used);

CREATE INDEX IF NOT EXISTS idx_qr_master_used_by    ON public.qr_master(used_by);

CREATE INDEX IF NOT EXISTS idx_qr_merchant_mapping_campaign_id  ON public.qr_merchant_mapping(campaign_id);

CREATE INDEX IF NOT EXISTS idx_qr_merchant_mapping_merchant_id  ON public.qr_merchant_mapping(merchant_id);

CREATE INDEX IF NOT EXISTS idx_qr_merchant_mapping_status       ON public.qr_merchant_mapping(status);

CREATE INDEX IF NOT EXISTS idx_qr_security_failed_attempts
  ON public.qr_security(failed_attempt_count)
  WHERE failed_attempt_count > 0;

CREATE INDEX IF NOT EXISTS idx_qr_security_locked
  ON public.qr_security(locked_until)
  WHERE locked_until IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reports_created_at    ON public.reports(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_generated_by  ON public.reports(generated_by);

CREATE INDEX IF NOT EXISTS idx_reports_report_type   ON public.reports(report_type);

CREATE INDEX IF NOT EXISTS idx_scan_history_campaign_id   ON public.scan_history (campaign_id);

CREATE INDEX IF NOT EXISTS idx_scan_history_city          ON public.scan_history (city);

CREATE INDEX IF NOT EXISTS idx_scan_history_created_at    ON public.scan_history (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_scan_history_location_src  ON public.scan_history (location_source);

CREATE INDEX IF NOT EXISTS idx_scan_history_merchant_id   ON public.scan_history (merchant_id);

CREATE INDEX IF NOT EXISTS idx_scan_history_state         ON public.scan_history (state);

CREATE INDEX IF NOT EXISTS idx_scan_history_user_id       ON public.scan_history (user_id);

CREATE INDEX IF NOT EXISTS idx_scan_locations_city         ON public.scan_locations(city);

CREATE INDEX IF NOT EXISTS idx_scan_locations_merchant_id  ON public.scan_locations(merchant_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sheet_sync_config_singleton
  ON public.sheet_sync_config ((true))
  WHERE is_auto_sync IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sheet_sync_log_config_id  ON public.sheet_sync_log (config_id);

CREATE INDEX IF NOT EXISTS idx_sheet_sync_log_started_at ON public.sheet_sync_log (started_at DESC);

CREATE INDEX IF NOT EXISTS idx_spin_history_spun_at  ON public.spin_history(spun_at DESC);

CREATE INDEX IF NOT EXISTS idx_spin_history_user_id  ON public.spin_history(user_id);

CREATE INDEX IF NOT EXISTS idx_spin_segments_is_active  ON public.spin_segments(is_active);

CREATE INDEX IF NOT EXISTS idx_users_phone         ON public.users(phone);

CREATE INDEX IF NOT EXISTS idx_users_referred_by   ON public.users(referred_by);

CREATE INDEX IF NOT EXISTS idx_users_role          ON public.users(role);

CREATE INDEX IF NOT EXISTS idx_users_tier          ON public.users(tier);

CREATE UNIQUE INDEX IF NOT EXISTS mission_progress_unique_onetime
  ON public.mission_progress(mission_id, user_id)
  WHERE period_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS mission_progress_unique_period
  ON public.mission_progress(mission_id, user_id, period_key)
  WHERE period_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS reward_redemptions_redemption_code_key
  ON public.reward_redemptions (redemption_code);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_condition_user
  ON public.mission_condition_progress(condition_id, user_id)
  WHERE period_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_condition_user_period
  ON public.mission_condition_progress(condition_id, user_id, period_key)
  WHERE period_key IS NOT NULL;


-- =============================================================
-- FUNCTIONS & RPCs
-- =============================================================

CREATE OR REPLACE FUNCTION public._consumer_demo_wallet_setup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone text;
BEGIN
  SELECT phone INTO v_phone
  FROM public.users
  WHERE id = NEW.user_id;

  IF v_phone = '+60139991122' THEN
    UPDATE public.wallet
    SET points = 5000, tokens = 20, tickets = 20, stamps = 30
    WHERE user_id = NEW.user_id;

    UPDATE public.users
    SET tier = 'captain'
    WHERE id = NEW.user_id;
  END IF;

  RETURN NEW;
END;
$$;


CREATE OR REPLACE FUNCTION public._credit_wallet(
  p_user_id     uuid,
  p_reward_type text,
  p_amount      numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.wallet
  SET
    points  = points  + CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  + CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets + CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END,
    stamps  = stamps  + CASE WHEN p_reward_type = 'stamps'  THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;
END;
$$;


CREATE OR REPLACE FUNCTION public._debit_wallet(
  p_user_id     uuid,
  p_reward_type text,
  p_amount      integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance integer;
BEGIN
  -- Lock the wallet row to prevent concurrent over-spend
  SELECT
    CASE p_reward_type
      WHEN 'points'  THEN points
      WHEN 'tokens'  THEN tokens
      WHEN 'tickets' THEN tickets
      WHEN 'stamps'  THEN stamps
      ELSE NULL
    END
  INTO v_balance
  FROM public.wallet
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance IS NULL THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  IF v_balance < p_amount THEN
    RETURN FALSE;
  END IF;

  UPDATE public.wallet
  SET
    points  = points  - CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  - CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets - CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END,
    stamps  = stamps  - CASE WHEN p_reward_type = 'stamps'  THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  RETURN TRUE;
END;
$$;


CREATE OR REPLACE FUNCTION public._touch_sheet_sync_config()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


CREATE OR REPLACE FUNCTION public.get_tier_for_stamps(p_stamps integer)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT slug FROM public.tiers
     WHERE min_stamps <= p_stamps
     ORDER BY min_stamps DESC
     LIMIT 1),
    'rookie'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.get_tier_for_stamps(integer) FROM PUBLIC;


CREATE OR REPLACE FUNCTION public.admin_adjust_wallet(
  p_user_id  uuid,
  p_points   integer DEFAULT 0,
  p_tokens   integer DEFAULT 0,
  p_tickets  integer DEFAULT 0,
  p_stamps   integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_stamps integer;
  v_new_tier   text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Update wallet balances
  UPDATE public.wallet
  SET
    points  = GREATEST(0, points  + p_points),
    tokens  = GREATEST(0, tokens  + p_tokens),
    tickets = GREATEST(0, tickets + p_tickets),
    stamps  = GREATEST(0, stamps  + p_stamps)
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  -- If stamps were adjusted, sync users.total_stamps and recalculate tier
  IF p_stamps <> 0 THEN
    SELECT GREATEST(0, total_stamps + p_stamps)
    INTO v_new_stamps
    FROM public.users
    WHERE id = p_user_id;

    IF FOUND THEN
      v_new_tier := public.get_tier_for_stamps(v_new_stamps);

      UPDATE public.users
      SET total_stamps = v_new_stamps,
          tier         = v_new_tier
      WHERE id = p_user_id;
    END IF;
  END IF;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_delete_campaign_prize(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  DELETE FROM public.campaign_prizes WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'campaign_prize_not_found: %', p_id;
  END IF;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Deleting the public.users row cascades to wallet / redemptions / history;
  -- the BEFORE DELETE trigger clears qr_master safely first.
  -- NOTE: the corresponding auth.users identity is intentionally left intact
  -- (full auth deletion requires the service-role admin API).
  DELETE FROM public.users WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'user_not_found: %', p_user_id;
  END IF;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_get_referral_config()
RETURNS public.referral_config
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row public.referral_config%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  SELECT * INTO v_row FROM public.referral_config WHERE id = 1;
  RETURN v_row;
END; $$;


CREATE OR REPLACE FUNCTION public.admin_list_redemptions(p_limit integer DEFAULT 200)
RETURNS TABLE (
  id              uuid,
  redemption_code text,
  status          text,
  points_spent    integer,
  redeemed_at     timestamptz,
  expires_at      timestamptz,
  used_at         timestamptz,
  user_id         uuid,
  user_name       text,
  user_phone      text,
  reward_id       uuid,
  reward_name     text,
  reward_image    text,
  reward_category text,
  used_by         uuid,
  used_by_name    text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  UPDATE public.reward_redemptions
  SET    status = 'expired'
  WHERE  status = 'active' AND expires_at IS NOT NULL AND expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.redemption_code, rr.status, rr.points_spent,
           rr.redeemed_at, rr.expires_at, rr.used_at,
           rr.user_id, u.full_name, u.phone,
           rr.reward_id, rc.name, rc.image_url, rc.category,
           rr.used_by, au.full_name
    FROM  public.reward_redemptions rr
    JOIN  public.users          u  ON u.id  = rr.user_id
    JOIN  public.reward_catalog rc ON rc.id = rr.reward_id
    LEFT JOIN public.users      au ON au.id = rr.used_by
    ORDER BY rr.redeemed_at DESC
    LIMIT p_limit;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_reset_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'user_not_found: %', p_user_id;
  END IF;

  -- Wallet back to the newly-registered baseline (1 welcome ticket).
  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 1, stamps = 0
  WHERE user_id = p_user_id;

  -- Users row back to baseline (identity + referral_code preserved).
  UPDATE public.users
  SET total_stamps = 0, current_stamp_progress = 0, tier = 'rookie'
  WHERE id = p_user_id;

  -- Return stock for ACTIVE (unconsumed) redemptions only — consistent with
  -- Cancel & Refund. Done BEFORE deleting the redemption rows. Clamped to total.
  UPDATE public.reward_catalog rc
  SET stock_remaining = LEAST(rc.stock_total, rc.stock_remaining + agg.cnt)
  FROM (
    SELECT reward_id, COUNT(*)::int AS cnt
    FROM public.reward_redemptions
    WHERE user_id = p_user_id AND status = 'active'
    GROUP BY reward_id
  ) agg
  WHERE rc.id = agg.reward_id;

  -- Clear all per-user activity/progress history.
  DELETE FROM public.reward_redemptions        WHERE user_id = p_user_id;
  DELETE FROM public.campaign_entries          WHERE user_id = p_user_id;
  DELETE FROM public.spin_history              WHERE user_id = p_user_id;
  DELETE FROM public.claim_history             WHERE user_id = p_user_id;
  DELETE FROM public.mission_progress          WHERE user_id = p_user_id;
  DELETE FROM public.mission_condition_progress WHERE user_id = p_user_id;
  DELETE FROM public.daily_streaks             WHERE user_id = p_user_id;
  DELETE FROM public.scan_history              WHERE user_id = p_user_id;
  DELETE FROM public.analytics                 WHERE user_id = p_user_id;
  DELETE FROM public.referrals
    WHERE referrer_id = p_user_id OR referred_user_id = p_user_id;

  -- Release QR codes and reset their PIN security state
  UPDATE public.qr_security qs
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = NULL
  FROM public.qr_master qm
  WHERE qm.code = qs.qr_code AND qm.used_by = p_user_id;

  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE used_by = p_user_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_reset_wallet(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 0, stamps = 0
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  -- Reset users table to match
  UPDATE public.users
  SET
    total_stamps           = 0,
    current_stamp_progress = 0,
    tier                   = 'rookie'
  WHERE id = p_user_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_update_redemption_status(
  p_redemption_id uuid,
  p_status        text,
  p_used_by       uuid    DEFAULT NULL,
  p_refund        boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row     public.reward_redemptions%ROWTYPE;
  v_admin   uuid := auth.uid();
  v_did_refund boolean := false;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF p_status NOT IN ('active', 'used', 'expired', 'cancelled') THEN
    RAISE EXCEPTION 'invalid_status: %', p_status;
  END IF;

  SELECT * INTO v_row FROM public.reward_redemptions WHERE id = p_redemption_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'redemption_not_found: %', p_redemption_id;
  END IF;

  -- Cancel & refund: credit points back + restore stock, exactly once,
  -- and only when leaving a non-cancelled state (guards against double refund).
  IF p_status = 'cancelled' AND p_refund AND v_row.status <> 'cancelled' THEN
    PERFORM public._credit_wallet(v_row.user_id, 'points', v_row.points_spent::numeric);
    UPDATE public.reward_catalog
       SET stock_remaining = stock_remaining + 1
     WHERE id = v_row.reward_id;
    v_did_refund := true;
  END IF;

  UPDATE public.reward_redemptions
  SET
    status     = p_status,
    -- 'used' stamps consumption; reverting to 'active' clears it.
    used_at    = CASE WHEN p_status = 'used'   THEN now()
                      WHEN p_status = 'active' THEN NULL
                      ELSE used_at END,
    used_by    = CASE WHEN p_status = 'used'   THEN COALESCE(p_used_by, v_admin)
                      WHEN p_status = 'active' THEN NULL
                      ELSE used_by END,
    -- Reactivating an expired redemption gives it a fresh 30-day window.
    expires_at = CASE WHEN p_status = 'active' AND v_row.status = 'expired'
                      THEN now() + interval '30 days'
                      ELSE expires_at END
  WHERE id = p_redemption_id;

  -- Audit trail via the existing analytics table. Uses the allowed
  -- 'reward_redeem' event_type (the analytics CHECK constraint) and records
  -- the lifecycle action in metadata. Non-fatal.
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'reward_redeem', v_row.user_id,
      jsonb_build_object(
        'action',        'status_change',
        'redemption_id', p_redemption_id,
        'from_status',   v_row.status,
        'to_status',     p_status,
        'refunded',      v_did_refund,
        'points',        v_row.points_spent,
        'admin_id',      v_admin
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_update_referral_config(
  p_enabled                boolean,
  p_referrer_points        integer,
  p_referrer_tokens        integer,
  p_referrer_tickets       integer,
  p_referrer_stamps        integer,
  p_referee_points         integer,
  p_referee_tokens         integer,
  p_referee_tickets        integer,
  p_referee_stamps         integer,
  p_max_referrals_per_user integer,
  p_daily_referral_limit   integer
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  UPDATE public.referral_config SET
    enabled = p_enabled,
    referrer_points = GREATEST(0, p_referrer_points),
    referrer_tokens = GREATEST(0, p_referrer_tokens),
    referrer_tickets = GREATEST(0, p_referrer_tickets),
    referrer_stamps = GREATEST(0, p_referrer_stamps),
    referee_points = GREATEST(0, p_referee_points),
    referee_tokens = GREATEST(0, p_referee_tokens),
    referee_tickets = GREATEST(0, p_referee_tickets),
    referee_stamps = GREATEST(0, p_referee_stamps),
    max_referrals_per_user = p_max_referrals_per_user,
    daily_referral_limit = p_daily_referral_limit,
    updated_at = now()
  WHERE id = 1;
END; $$;


CREATE OR REPLACE FUNCTION public.admin_upsert_campaign_prize(
  p_campaign_id   uuid,
  p_prize_id      uuid,
  p_rank_label    text    DEFAULT 'Grand Prize',
  p_sort_order    integer DEFAULT 1,
  p_quantity      integer DEFAULT 1,
  p_id            uuid    DEFAULT NULL   -- NULL = insert, non-NULL = update
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.campaign_prizes (
      campaign_id, prize_id, rank_label, sort_order, quantity
    )
    VALUES (p_campaign_id, p_prize_id, p_rank_label, p_sort_order, p_quantity)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.campaign_prizes
    SET
      prize_id    = p_prize_id,
      rank_label  = p_rank_label,
      sort_order  = p_sort_order,
      quantity    = p_quantity
    WHERE id = p_id AND campaign_id = p_campaign_id
    RETURNING id INTO v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'campaign_prize_not_found: %', p_id;
    END IF;
  END IF;

  RETURN v_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.claim_daily_streak(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_streak_row   public.daily_streaks%ROWTYPE;
  v_today        date := current_date;
  v_yesterday    date := current_date - 1;
  v_new_streak   integer;
  v_tokens       integer;
  v_next_tokens  integer;
BEGIN
  -- Auth check: caller must be the user themselves (or admin)
  IF auth.uid() <> p_user_id AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('result', 'unauthorized');
  END IF;

  -- Get or create streak row
  SELECT * INTO v_streak_row
  FROM public.daily_streaks
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.daily_streaks (user_id, current_streak, longest_streak, last_claim_date, total_days)
    VALUES (p_user_id, 0, 0, NULL, 0)
    RETURNING * INTO v_streak_row;
  END IF;

  -- Already claimed today?
  IF v_streak_row.last_claim_date = v_today THEN
    v_next_tokens := public.streak_day_reward(v_streak_row.current_streak + 1);
    RETURN jsonb_build_object(
      'result',            'already_claimed',
      'current_streak',    v_streak_row.current_streak,
      'next_reward_tokens', v_next_tokens,
      'tokens_earned',     0
    );
  END IF;

  -- Calculate new streak
  IF v_streak_row.last_claim_date = v_yesterday THEN
    -- Consecutive day: increment
    v_new_streak := v_streak_row.current_streak + 1;
  ELSE
    -- Missed day(s) or first ever claim: reset to 1
    v_new_streak := 1;
  END IF;

  -- Tokens for this claim
  v_tokens := public.streak_day_reward(v_new_streak);

  -- Award tokens to wallet
  UPDATE public.wallet
  SET tokens = tokens + v_tokens
  WHERE user_id = p_user_id;

  -- Update streak record
  UPDATE public.daily_streaks
  SET
    current_streak  = v_new_streak,
    longest_streak  = GREATEST(longest_streak, v_new_streak),
    last_claim_date = v_today,
    total_days      = total_days + 1,
    updated_at      = now()
  WHERE user_id = p_user_id;

  -- Log to analytics so it appears in Recent Activities + Transaction History
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'daily_claim',
      p_user_id,
      jsonb_build_object(
        'tokens_earned', v_tokens,
        'streak_day',    v_new_streak
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Next day preview
  v_next_tokens := public.streak_day_reward(v_new_streak + 1);

  RETURN jsonb_build_object(
    'result',             'claimed',
    'tokens_earned',      v_tokens,
    'current_streak',     v_new_streak,
    'next_reward_tokens', v_next_tokens
  );
END;
$$;


CREATE OR REPLACE FUNCTION public.claim_qr(
  p_user_id uuid,
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  tokens_earned      numeric,
  stamps_earned      integer,
  locked_until       timestamptz,
  attempts_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_qr              RECORD;
  v_sec             RECORD;
  v_mapping         RECORD;
  v_multiplier      numeric;
  v_base_tokens     numeric  := 1.0;
  v_final_tokens    numeric;
  v_merchant_id     uuid     := NULL;
  v_location_id     uuid     := NULL;
  v_campaign_id     uuid     := NULL;
  v_max_attempts    integer;
  v_lockout_mins    integer;
  v_new_count       integer;
  v_new_stamps      integer;
  v_new_tier        text;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN QUERY SELECT 'unauthorized'::text, NULL::numeric, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  INSERT INTO public.users (id, full_name, phone, role, referral_code)
  VALUES (p_user_id, 'User', '', 'consumer', substr(md5(p_user_id::text), 1, 8))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr FROM public.qr_master WHERE code = p_qr_code FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;
  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;
  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::numeric, NULL::integer, v_sec.lu, 0::integer;
    RETURN;
  END IF;

  IF v_sec.pin <> p_pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;
    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count,
          locked_until = now() + (v_lockout_mins || ' minutes')::interval,
          last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'pin_locked'::text, NULL::numeric, NULL::integer,
                          (now() + (v_lockout_mins || ' minutes')::interval), 0::integer;
    ELSE
      UPDATE public.qr_security SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::numeric, NULL::integer,
                          NULL::timestamptz, (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  UPDATE public.qr_security SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- qr_merchant_mapping has NO location_id column — omitted intentionally.
  SELECT merchant_id, campaign_id, COALESCE(token_reward, 1.0) AS token_reward
  INTO v_mapping FROM public.qr_merchant_mapping WHERE qr_code = p_qr_code;
  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
  END IF;

  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := GREATEST(0.1::numeric, v_base_tokens * v_multiplier);

  UPDATE public.qr_master SET is_used = TRUE, used_by = p_user_id, used_at = now() WHERE id = v_qr.id;

  BEGIN
    PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
    PERFORM public._credit_wallet(p_user_id, 'stamps', 1::numeric);
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.qr_master SET is_used = FALSE, used_by = NULL, used_at = NULL WHERE id = v_qr.id;
    RETURN QUERY SELECT 'wallet_error'::text, NULL::numeric, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END;

  BEGIN
    SELECT total_stamps + 1 INTO v_new_stamps FROM public.users WHERE id = p_user_id;
    IF FOUND THEN
      SELECT t.slug INTO v_new_tier FROM public.tiers t
      WHERE t.min_stamps <= v_new_stamps ORDER BY t.min_stamps DESC LIMIT 1;
      UPDATE public.users SET total_stamps = v_new_stamps, tier = COALESCE(v_new_tier, 'rookie') WHERE id = p_user_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    INSERT INTO public.claim_history (user_id, qr_id, merchant_id, location_id, campaign_id,
                                      tokens_earned, stamps_earned, tier_multiplier, base_token_reward)
    VALUES (p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
            v_final_tokens, 1, v_multiplier, v_base_tokens);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Analytics now includes stamps_earned so Transaction History and
  -- Notifications can display the complete reward (tokens + stamps).
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('qr_claim', p_user_id,
      jsonb_build_object(
        'qr_code',       p_qr_code,
        'tokens_earned', v_final_tokens,
        'stamps_earned', 1,
        'multiplier',    v_multiplier
      ));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'claimed'::text, v_final_tokens, 1::integer, NULL::timestamptz, NULL::integer;
END;
$$;


CREATE OR REPLACE FUNCTION public.clear_qr_master_on_user_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Clear all three fields together (the FK's ON DELETE SET NULL would clear
  -- only used_by and leave used_at, violating qr_master_used_fields_consistent).
  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE used_by = OLD.id;
  RETURN OLD;
END;
$$;


CREATE OR REPLACE FUNCTION public.complete_mission(
  p_user_id    uuid,
  p_mission_id uuid,
  p_period_key text DEFAULT NULL
)
RETURNS TABLE (
  result          text,
  progress        integer,
  action_count    integer,
  reward_credited boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mission      RECORD;
  v_prog         RECORD;
  v_period       text;
BEGIN
  -- Caller must be who they claim
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Load mission
  SELECT id, type, is_active, action_count, reward_type, reward_amount,
         valid_from, valid_until
  INTO v_mission
  FROM public.missions
  WHERE id = p_mission_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, 0, 0, false;
    RETURN;
  END IF;

  IF NOT v_mission.is_active
     OR (v_mission.valid_from  IS NOT NULL AND v_mission.valid_from  > now())
     OR (v_mission.valid_until IS NOT NULL AND v_mission.valid_until <= now())
  THEN
    RETURN QUERY SELECT 'not_active'::text, 0, v_mission.action_count, false;
    RETURN;
  END IF;

  -- Determine effective period key
  v_period := CASE v_mission.type
    WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
    WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
    ELSE p_period_key
  END;

  -- Read existing progress row
  IF v_period IS NOT NULL THEN
    SELECT progress, completed INTO v_prog
    FROM public.mission_progress
    WHERE mission_id = p_mission_id
      AND user_id    = p_user_id
      AND period_key = v_period;
  ELSE
    SELECT progress, completed INTO v_prog
    FROM public.mission_progress
    WHERE mission_id = p_mission_id
      AND user_id    = p_user_id
      AND period_key IS NULL;
  END IF;

  -- Already completed this period
  IF FOUND AND v_prog.completed THEN
    RETURN QUERY SELECT 'already_completed'::text, v_prog.progress, v_mission.action_count, false;
    RETURN;
  END IF;

  -- Upsert progress and mark complete atomically
  IF v_period IS NOT NULL THEN
    INSERT INTO public.mission_progress
      (mission_id, user_id, progress, completed, completed_at, period_key)
    VALUES
      (p_mission_id, p_user_id, v_mission.action_count, TRUE, now(), v_period)
    ON CONFLICT (mission_id, user_id, period_key)
      WHERE period_key IS NOT NULL
    DO UPDATE SET
      progress     = v_mission.action_count,
      completed    = TRUE,
      completed_at = now();
  ELSE
    INSERT INTO public.mission_progress
      (mission_id, user_id, progress, completed, completed_at, period_key)
    VALUES
      (p_mission_id, p_user_id, v_mission.action_count, TRUE, now(), NULL)
    ON CONFLICT (mission_id, user_id)
      WHERE period_key IS NULL
    DO UPDATE SET
      progress     = v_mission.action_count,
      completed    = TRUE,
      completed_at = now();
  END IF;

  -- Credit reward
  PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'mission_complete',
    p_user_id,
    jsonb_build_object(
      'mission_id',    p_mission_id,
      'mission_type',  v_mission.type,
      'reward_type',   v_mission.reward_type,
      'reward_amount', v_mission.reward_amount,
      'period_key',    v_period
    )
  );

  RETURN QUERY SELECT
    'completed'::text,
    v_mission.action_count,
    v_mission.action_count,
    true;
END;
$$;


CREATE OR REPLACE FUNCTION public.draw_campaign_winner(p_campaign_id uuid)
RETURNS TABLE (result text, winner_user_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign    RECORD;
  v_grand_total bigint := 0;
  v_random      bigint;
  v_winner_id   uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Lock campaign to prevent concurrent draws
  SELECT id, status, prize_id INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'campaign_not_found'::text, NULL::uuid;
    RETURN;
  END IF;

  IF v_campaign.status = 'completed' THEN
    RETURN QUERY SELECT 'already_drawn'::text, NULL::uuid;
    RETURN;
  END IF;

  -- Total ticket pool
  SELECT COALESCE(SUM(tickets_used), 0) INTO v_grand_total
  FROM public.campaign_entries
  WHERE campaign_id = p_campaign_id;

  IF v_grand_total = 0 THEN
    RETURN QUERY SELECT 'no_entries'::text, NULL::uuid;
    RETURN;
  END IF;

  -- Weighted random pick: random in [0, grand_total)
  v_random := floor(random() * v_grand_total)::bigint;

  -- Walk cumulative weights; first user whose running total exceeds
  -- v_random is the winner.
  SELECT user_id INTO v_winner_id
  FROM (
    SELECT
      user_id,
      SUM(tickets_used) OVER (ORDER BY user_id ROWS UNBOUNDED PRECEDING) AS cum_weight
    FROM (
      SELECT user_id, SUM(tickets_used) AS tickets_used
      FROM public.campaign_entries
      WHERE campaign_id = p_campaign_id
      GROUP BY user_id
    ) agg
  ) ranked
  WHERE cum_weight > v_random
  ORDER BY cum_weight
  LIMIT 1;

  -- Mark campaign complete with winner
  UPDATE public.campaigns
  SET
    winner_user_id = v_winner_id,
    status         = 'completed'
  WHERE id = p_campaign_id;

  -- Decrement prize stock
  UPDATE public.prizes
  SET stock_remaining = GREATEST(stock_remaining - 1, 0)
  WHERE id = v_campaign.prize_id;

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'campaign_entry',      -- closest available; metadata identifies draw
    auth.uid(),
    jsonb_build_object(
      'admin_action',   'draw_winner',
      'campaign_id',    p_campaign_id,
      'winner_user_id', v_winner_id,
      'total_tickets',  v_grand_total
    )
  );

  RETURN QUERY SELECT 'winner_drawn'::text, v_winner_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.enter_campaign(
  p_user_id      uuid,
  p_campaign_id  uuid,
  p_tickets      integer
)
RETURNS TABLE (
  result            text,
  tickets_used      integer,
  tickets_remaining integer,
  total_entered     integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign       RECORD;
  v_already_in     integer := 0;
  v_wallet_tickets integer;
  v_debited        boolean;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_tickets <= 0 THEN
    RAISE EXCEPTION 'tickets_must_be_positive';
  END IF;

  -- Lock campaign row to prevent concurrent status changes during entry
  SELECT id, status, end_date, max_tickets_per_user
  INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'campaign_not_found'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.status <> 'active' THEN
    RETURN QUERY SELECT 'campaign_not_active'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.end_date <= now() THEN
    RETURN QUERY SELECT 'campaign_expired'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  -- Sum user's existing entries for this campaign.
  -- Use explicit alias `ce` to avoid ambiguity with RETURNS TABLE column `tickets_used`.
  SELECT COALESCE(SUM(ce.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce
  WHERE ce.campaign_id = p_campaign_id
    AND ce.user_id     = p_user_id;

  IF (v_already_in + p_tickets) > v_campaign.max_tickets_per_user THEN
    RETURN QUERY SELECT 'ticket_cap_exceeded'::text,
                        NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  -- Debit tickets from wallet (acquires wallet row lock)
  v_debited := public._debit_wallet(p_user_id, 'tickets', p_tickets);

  IF NOT v_debited THEN
    RETURN QUERY SELECT 'insufficient_tickets'::text,
                        NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  -- Record the entry
  INSERT INTO public.campaign_entries (campaign_id, user_id, tickets_used)
  VALUES (p_campaign_id, p_user_id, p_tickets);

  -- Read updated wallet balance
  SELECT w.tickets INTO v_wallet_tickets
  FROM public.wallet w
  WHERE w.user_id = p_user_id;

  -- Sum total entries for this user in this campaign (including this one)
  SELECT COALESCE(SUM(ce2.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce2
  WHERE ce2.campaign_id = p_campaign_id
    AND ce2.user_id     = p_user_id;

  -- Advance enter_campaign mission progress (non-fatal — must not block the entry)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'enter_campaign', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'entered'::text,
                      p_tickets::integer,
                      v_wallet_tickets::integer,
                      v_already_in::integer;
END;
$$;


CREATE OR REPLACE FUNCTION public.generate_qr_batch(
  p_size     integer,
  p_admin_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET statement_timeout = '120s'
SET search_path = public
AS $$
DECLARE
  v_batch_id      uuid;
  v_max_seq       bigint;
  v_start_seq     bigint;
  v_end_seq       bigint;
  v_edge_base_url text;
  v_service_key   text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF p_size < 1 OR p_size > 500000 THEN
    RAISE EXCEPTION 'invalid_batch_size: must be between 1 and 500000';
  END IF;

  -- Atomically claim sequence range
  SELECT value::bigint INTO v_max_seq
  FROM public.system_config
  WHERE key = 'qr_sequence_current'
  FOR UPDATE;

  v_start_seq := v_max_seq + 1;
  v_end_seq   := v_max_seq + p_size;

  IF v_end_seq > 99999999 THEN
    RAISE EXCEPTION 'sequence_exhausted: maximum 99,999,999 codes reached';
  END IF;

  UPDATE public.system_config
  SET value = v_end_seq::text
  WHERE key = 'qr_sequence_current';

  -- Create batch record
  INSERT INTO public.qr_batches (
    size, generated_by,
    start_sequence, end_sequence,
    generation_status
  )
  VALUES (
    p_size, p_admin_id,
    v_start_seq, v_end_seq,
    'pending'
  )
  RETURNING id INTO v_batch_id;

  -- Bulk-insert QR master rows using new XXXX-XXXX format
  INSERT INTO public.qr_master (code, batch_id)
  SELECT
    'DABO-' || public.to_dabo_serial(gs),
    v_batch_id
  FROM generate_series(v_start_seq, v_end_seq) AS gs;

  -- PIN generation (set-based, weak-PIN filtered)
  LOOP
    WITH candidates AS (
      SELECT
        qm.code,
        lpad((floor(random() * 1000000))::bigint::text, 6, '0') AS candidate_pin
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id AND qs.id IS NULL
    )
    INSERT INTO public.qr_security (qr_code, pin)
    SELECT code, candidate_pin FROM candidates
    WHERE NOT public.is_weak_pin(candidate_pin)
    ON CONFLICT (qr_code) DO NOTHING;

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id AND qs.id IS NULL
    );
  END LOOP;

  -- Mark as generating
  UPDATE public.qr_batches
  SET generation_status = 'generating', generation_started_at = now()
  WHERE id = v_batch_id;

  -- Fire Edge Function via pg_net
  SELECT value INTO v_edge_base_url FROM public.system_config WHERE key = 'edge_function_base_url';
  SELECT value INTO v_service_key   FROM public.system_config WHERE key = 'service_role_key';

  IF v_edge_base_url IS NOT NULL
     AND v_edge_base_url NOT LIKE '%<project-ref>%'
     AND v_service_key IS NOT NULL
     AND v_service_key <> ''
  THEN
    PERFORM net.http_post(
      url     := v_edge_base_url || '/generate-qr-images',
      headers := jsonb_build_object(
        'Content-Type',  'application/json',
        'Authorization', 'Bearer ' || v_service_key
      ),
      body    := jsonb_build_object('batch_id', v_batch_id),
      timeout_milliseconds := 5000
    );
  END IF;

  RETURN v_batch_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.get_campaign_scan_performance()
RETURNS TABLE (
  campaign_id    uuid,
  campaign_title text,
  scan_count     bigint,
  total_tokens   bigint,
  total_stamps   bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    campaign_id,
    campaign_title,
    COUNT(*)              AS scan_count,
    SUM(token_reward)     AS total_tokens,
    SUM(stamp_reward)     AS total_stamps
  FROM public.scan_history
  WHERE campaign_id IS NOT NULL
  GROUP BY campaign_id, campaign_title
  ORDER BY scan_count DESC;
$$;


CREATE OR REPLACE FUNCTION public.get_city_distribution(p_limit integer DEFAULT 10)
RETURNS TABLE (
  city       text,
  state      text,
  country    text,
  scan_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    city,
    state,
    country,
    COUNT(*) AS scan_count
  FROM public.scan_history
  WHERE city IS NOT NULL
  GROUP BY city, state, country
  ORDER BY scan_count DESC
  LIMIT p_limit;
$$;


CREATE OR REPLACE FUNCTION public.get_daily_scan_data(p_days integer DEFAULT 30)
RETURNS TABLE (
  scan_date  date,
  scan_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    created_at::date      AS scan_date,
    COUNT(*)              AS scan_count
  FROM public.scan_history
  WHERE created_at >= now() - (p_days || ' days')::interval
  GROUP BY created_at::date
  ORDER BY scan_date ASC;
$$;


CREATE OR REPLACE FUNCTION public.get_hourly_scan_data(p_days integer DEFAULT 7)
RETURNS TABLE (
  hour_bucket timestamptz,
  scan_count  bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    date_trunc('hour', created_at) AS hour_bucket,
    COUNT(*)                       AS scan_count
  FROM public.scan_history
  WHERE created_at >= now() - (p_days || ' days')::interval
  GROUP BY date_trunc('hour', created_at)
  ORDER BY hour_bucket ASC;
$$;


CREATE OR REPLACE FUNCTION public.get_location_consent_stats()
RETURNS TABLE (
  location_source text,
  scan_count      bigint,
  percentage      numeric
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH totals AS (
    SELECT COUNT(*) AS grand_total FROM public.scan_history
  )
  SELECT
    COALESCE(location_source, 'none') AS location_source,
    COUNT(*)                          AS scan_count,
    ROUND(
      COUNT(*) * 100.0 / NULLIF((SELECT grand_total FROM totals), 0),
      1
    )                                 AS percentage
  FROM public.scan_history
  GROUP BY location_source
  ORDER BY scan_count DESC;
$$;


CREATE OR REPLACE FUNCTION public.get_merchant_scan_leaderboard(p_limit integer DEFAULT 10)
RETURNS TABLE (
  merchant_id   uuid,
  merchant_name text,
  scan_count    bigint,
  last_scan_at  timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    merchant_id,
    merchant_name,
    COUNT(*)             AS scan_count,
    MAX(created_at)      AS last_scan_at
  FROM public.scan_history
  WHERE merchant_id IS NOT NULL
  GROUP BY merchant_id, merchant_name
  ORDER BY scan_count DESC
  LIMIT p_limit;
$$;


CREATE OR REPLACE FUNCTION public.get_referral_invite(p_code text)
RETURNS TABLE (
  valid                 boolean,
  referrer_first_name   text,
  referrer_phone_masked text,
  enabled               boolean,
  referee_points        integer,
  referee_tokens        integer,
  referee_tickets       integer,
  referee_stamps        integer
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (u.id IS NOT NULL)                                       AS valid,
    COALESCE(u.first_name, split_part(u.full_name, ' ', 1))  AS referrer_first_name,
    public.mask_phone(u.phone)                               AS referrer_phone_masked,
    COALESCE(c.enabled, true)                                AS enabled,
    COALESCE(c.referee_points, 0),
    COALESCE(c.referee_tokens, 0),
    COALESCE(c.referee_tickets, 0),
    COALESCE(c.referee_stamps, 0)
  FROM (SELECT 1) AS dummy
  LEFT JOIN public.users u
    ON u.referral_code = upper(trim(coalesce(p_code, '')))
   AND coalesce(trim(p_code), '') <> ''
  LEFT JOIN public.referral_config c ON c.id = 1;
$$;


CREATE OR REPLACE FUNCTION public.get_referral_rewards()
RETURNS TABLE (
  enabled boolean,
  points  integer,
  tokens  integer,
  tickets integer,
  stamps  integer
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT enabled, referrer_points, referrer_tokens, referrer_tickets, referrer_stamps
  FROM public.referral_config
  WHERE id = 1;
$$;


CREATE OR REPLACE FUNCTION public.get_repeat_scan_count()
RETURNS TABLE (
  repeat_users bigint,
  total_users  bigint,
  repeat_rate  numeric
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH user_scan_counts AS (
    SELECT user_id, COUNT(*) AS cnt
    FROM public.scan_history
    WHERE user_id IS NOT NULL
    GROUP BY user_id
  )
  SELECT
    COUNT(*) FILTER (WHERE cnt > 1)  AS repeat_users,
    COUNT(*)                          AS total_users,
    ROUND(
      COUNT(*) FILTER (WHERE cnt > 1) * 100.0 / NULLIF(COUNT(*), 0),
      1
    )                                 AS repeat_rate
  FROM user_scan_counts;
$$;


CREATE OR REPLACE FUNCTION public.get_state_distribution(p_limit integer DEFAULT 10)
RETURNS TABLE (
  state      text,
  country    text,
  scan_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    state,
    country,
    COUNT(*) AS scan_count
  FROM public.scan_history
  WHERE state IS NOT NULL
  GROUP BY state, country
  ORDER BY scan_count DESC
  LIMIT p_limit;
$$;


CREATE OR REPLACE FUNCTION public.get_streak_status(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row         public.daily_streaks%ROWTYPE;
  v_today       date := current_date;
  v_can_claim   boolean;
  v_next_tokens integer;
  v_schedule    jsonb;
BEGIN
  IF auth.uid() <> p_user_id AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('result', 'unauthorized');
  END IF;

  SELECT * INTO v_row FROM public.daily_streaks WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    -- New user: never claimed
    v_can_claim   := TRUE;
    v_next_tokens := public.streak_day_reward(1);
    RETURN jsonb_build_object(
      'current_streak',     0,
      'longest_streak',     0,
      'last_claim_date',    NULL,
      'can_claim_today',    TRUE,
      'next_reward_tokens', v_next_tokens,
      'total_days',         0
    );
  END IF;

  v_can_claim   := (v_row.last_claim_date IS DISTINCT FROM v_today);
  v_next_tokens := public.streak_day_reward(
    CASE WHEN v_can_claim THEN v_row.current_streak + 1 ELSE v_row.current_streak END
  );

  RETURN jsonb_build_object(
    'current_streak',     v_row.current_streak,
    'longest_streak',     v_row.longest_streak,
    'last_claim_date',    v_row.last_claim_date,
    'can_claim_today',    v_can_claim,
    'next_reward_tokens', v_next_tokens,
    'total_days',         v_row.total_days
  );
END;
$$;


CREATE OR REPLACE FUNCTION public.get_system_config_int(p_key text, p_default integer)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT value::integer FROM public.system_config WHERE key = p_key),
    p_default
  );
$$;


CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(t.token_multiplier, 1.0)
  FROM public.users u
  LEFT JOIN public.tiers t ON t.slug = u.tier
  WHERE u.id = p_user_id;
$$;


CREATE OR REPLACE FUNCTION public.get_user_redemptions(p_user_id uuid)
RETURNS TABLE (
  id                 uuid,
  reward_id          uuid,
  reward_name        text,
  reward_image       text,
  points_spent       integer,
  status             text,
  redeemed_at        timestamptz,
  expires_at         timestamptz,
  used_at            timestamptz,
  redemption_code    text,
  reward_description text,
  reward_category    text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RETURN;
  END IF;

  UPDATE public.reward_redemptions
  SET    status     = 'expired'
  WHERE  user_id    = p_user_id
    AND  status     = 'active'
    AND  expires_at IS NOT NULL
    AND  expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.reward_id, rc.name, rc.image_url, rr.points_spent,
           rr.status, rr.redeemed_at, rr.expires_at, rr.used_at, rr.redemption_code,
           rc.description, rc.category
    FROM  public.reward_redemptions rr
    JOIN  public.reward_catalog     rc ON rc.id = rr.reward_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$$;


CREATE OR REPLACE FUNCTION public.import_merchant_mapping(
  p_rows      jsonb,
  p_admin_id  uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row         jsonb;
  v_qr_code     text;
  v_merchant_id uuid;
  v_campaign_id uuid;
  v_token_rwd   integer;
  v_status      text;

  v_qr_rec      RECORD;
  v_imported    integer := 0;
  v_updated     integer := 0;
  v_skipped     integer := 0;
  v_errors      jsonb   := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    -- Extract and validate fields
    v_qr_code := trim(v_row ->> 'qr_code');

    IF v_qr_code IS NULL OR v_qr_code = '' THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'qr_code_required'
      );
      CONTINUE;
    END IF;

    -- Parse merchant_id
    BEGIN
      v_merchant_id := (v_row ->> 'merchant_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'invalid_merchant_id'
      );
      CONTINUE;
    END;

    IF v_merchant_id IS NULL THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'merchant_id_required'
      );
      CONTINUE;
    END IF;

    -- Parse optional campaign_id
    v_campaign_id := NULL;
    IF v_row ->> 'campaign_id' IS NOT NULL THEN
      BEGIN
        v_campaign_id := (v_row ->> 'campaign_id')::uuid;
      EXCEPTION WHEN OTHERS THEN
        v_errors := v_errors || jsonb_build_object(
          'qr_code', v_qr_code, 'reason', 'invalid_campaign_id'
        );
        CONTINUE;
      END;
    END IF;

    -- Parse token_reward (default 1, must be >= 0)
    v_token_rwd := COALESCE((v_row ->> 'token_reward')::integer, 1);
    IF v_token_rwd < 0 THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'token_reward_negative'
      );
      CONTINUE;
    END IF;

    -- Parse status (default 'active')
    v_status := COALESCE(lower(trim(v_row ->> 'status')), 'active');
    IF v_status NOT IN ('active', 'inactive') THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'invalid_status'
      );
      CONTINUE;
    END IF;

    -- Verify qr_master row exists and is not already used
    SELECT id, is_used INTO v_qr_rec
    FROM public.qr_master
    WHERE code = v_qr_code;

    IF NOT FOUND THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'qr_not_found'
      );
      CONTINUE;
    END IF;

    IF v_qr_rec.is_used THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    -- Verify merchant exists
    IF NOT EXISTS (SELECT 1 FROM public.merchants WHERE id = v_merchant_id) THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'merchant_not_found'
      );
      CONTINUE;
    END IF;

    -- Verify campaign exists (if supplied)
    IF v_campaign_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.campaigns WHERE id = v_campaign_id)
    THEN
      v_errors := v_errors || jsonb_build_object(
        'qr_code', v_qr_code, 'reason', 'campaign_not_found'
      );
      CONTINUE;
    END IF;

    -- Upsert mapping (stamp_reward is ALWAYS 1 — business rule)
    INSERT INTO public.qr_merchant_mapping (
      qr_code,
      merchant_id,
      campaign_id,
      token_reward,
      stamp_reward,     -- enforced = 1; input value is intentionally ignored
      status,
      imported_by
    )
    VALUES (
      v_qr_code,
      v_merchant_id,
      v_campaign_id,
      v_token_rwd,
      1,
      v_status,
      p_admin_id
    )
    ON CONFLICT (qr_code) DO UPDATE SET
      merchant_id  = EXCLUDED.merchant_id,
      campaign_id  = EXCLUDED.campaign_id,
      token_reward = EXCLUDED.token_reward,
      stamp_reward = 1,              -- enforce on update too
      status       = EXCLUDED.status,
      imported_at  = now(),
      imported_by  = EXCLUDED.imported_by;

    IF (xmax::text::bigint > 0) THEN
      -- xmax non-zero means an existing row was updated
      v_updated := v_updated + 1;
    ELSE
      v_imported := v_imported + 1;
    END IF;

  END LOOP;

  RETURN jsonb_build_object(
    'imported', v_imported,
    'updated',  v_updated,
    'skipped',  v_skipped,
    'errors',   v_errors
  );
END;
$$;


CREATE OR REPLACE FUNCTION public.increment_mission_progress(
  p_user_id     uuid,
  p_action_type text,
  p_period_key  text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mission          RECORD;
  v_condition        RECORD;
  v_progress_row     RECORD;
  v_cond_done        RECORD;
  v_effective_period text;
  v_all_complete     boolean;
  v_existing_prog    integer;
  v_existing_done    boolean;
BEGIN
  -- ================================================================
  -- PART 1 — Legacy single-condition missions
  -- ================================================================
  FOR v_mission IN
    SELECT id, type, action_count, reward_type, reward_amount,
           is_repeatable, reset_strategy
    FROM public.missions
    WHERE is_active   = TRUE
      AND action_type = p_action_type
      AND (valid_from  IS NULL OR valid_from  <= now())
      AND (valid_until IS NULL OR valid_until >  now())
      AND NOT EXISTS (
        SELECT 1 FROM public.mission_conditions mc
        WHERE mc.mission_id = missions.id
      )
  LOOP
    v_effective_period := CASE v_mission.type
      WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
      ELSE p_period_key
    END;

    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES (v_mission.id, p_user_id, 1, v_effective_period)
      ON CONFLICT (mission_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress
          ELSE mission_progress.progress + 1
        END;
    ELSE
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES (v_mission.id, p_user_id, 1, NULL)
      ON CONFLICT (mission_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress
          ELSE mission_progress.progress + 1
        END;
    END IF;

    -- Read back
    IF v_effective_period IS NOT NULL THEN
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id AND user_id = p_user_id
        AND period_key = v_effective_period;
    ELSE
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id AND user_id = p_user_id
        AND period_key IS NULL;
    END IF;

    -- Complete check
    IF NOT v_progress_row.completed
       AND v_progress_row.progress >= v_mission.action_count
    THEN
      -- Mark completed
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key = v_effective_period;
      ELSE
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key IS NULL;
      END IF;

      -- Credit reward
      PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

      -- Analytics
      INSERT INTO public.analytics (event_type, user_id, metadata)
      VALUES ('mission_complete', p_user_id,
        jsonb_build_object(
          'mission_id',    v_mission.id,
          'mission_type',  v_mission.type,
          'reward_type',   v_mission.reward_type,
          'reward_amount', v_mission.reward_amount,
          'period_key',    v_effective_period,
          'is_repeatable', v_mission.is_repeatable
        )
      );

      -- Repeatable reset: delete the progress row so the cycle can restart
      IF v_mission.is_repeatable THEN
        IF v_effective_period IS NOT NULL THEN
          DELETE FROM public.mission_progress
          WHERE mission_id = v_mission.id AND user_id = p_user_id
            AND period_key = v_effective_period;
        ELSE
          DELETE FROM public.mission_progress
          WHERE mission_id = v_mission.id AND user_id = p_user_id
            AND period_key IS NULL;
        END IF;
      END IF;
    END IF;
  END LOOP;


  -- ================================================================
  -- PART 2 — Composite multi-condition missions
  --          Uses explicit SELECT + INSERT/UPDATE instead of
  --          ON CONFLICT with partial-index predicate.
  -- ================================================================
  FOR v_condition IN
    SELECT
      mc.id            AS condition_id,
      mc.mission_id,
      mc.action_count  AS cond_action_count,
      m.type           AS mission_type,
      m.reward_type,
      m.reward_amount,
      m.is_repeatable,
      m.campaign_id,
      m.reset_strategy
    FROM public.mission_conditions mc
    JOIN public.missions m ON m.id = mc.mission_id
    WHERE mc.action_type = p_action_type
      AND m.is_active    = TRUE
      AND (m.valid_from  IS NULL OR m.valid_from  <= now())
      AND (m.valid_until IS NULL OR m.valid_until >  now())
  LOOP
    v_effective_period := CASE v_condition.mission_type
      WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
      ELSE p_period_key
    END;

    -- ── Step a: explicit SELECT → INSERT or UPDATE ──────────────────────
    IF v_effective_period IS NOT NULL THEN
      SELECT progress, completed
        INTO v_existing_prog, v_existing_done
      FROM public.mission_condition_progress
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   = v_effective_period;
    ELSE
      SELECT progress, completed
        INTO v_existing_prog, v_existing_done
      FROM public.mission_condition_progress
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   IS NULL;
    END IF;

    IF NOT FOUND THEN
      INSERT INTO public.mission_condition_progress
        (mission_id, condition_id, user_id, progress, period_key)
      VALUES (v_condition.mission_id, v_condition.condition_id, p_user_id, 1, v_effective_period);
      v_existing_prog := 1;
      v_existing_done := FALSE;
    ELSIF NOT v_existing_done THEN
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_condition_progress
        SET progress = progress + 1, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   = v_effective_period;
      ELSE
        UPDATE public.mission_condition_progress
        SET progress = progress + 1, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   IS NULL;
      END IF;
      v_existing_prog := v_existing_prog + 1;
    END IF;

    -- ── Step b: mark THIS condition complete if threshold reached ───────
    IF NOT v_existing_done AND v_existing_prog >= v_condition.cond_action_count THEN
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_condition_progress
        SET completed = TRUE, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   = v_effective_period;
      ELSE
        UPDATE public.mission_condition_progress
        SET completed = TRUE, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   IS NULL;
      END IF;
    END IF;

    -- ── Step c: guard against double-credit ────────────────────────────
    IF v_effective_period IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key = v_effective_period
          AND completed  = TRUE
      ) THEN CONTINUE; END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key IS NULL
          AND completed  = TRUE
      ) THEN CONTINUE; END IF;
    END IF;

    -- ── Step d: check ALL conditions are complete ──────────────────────
    v_all_complete := TRUE;
    FOR v_cond_done IN
      SELECT mc2.id AS cid
      FROM public.mission_conditions mc2
      WHERE mc2.mission_id = v_condition.mission_id
    LOOP
      IF v_effective_period IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress mcp
          WHERE mcp.condition_id = v_cond_done.cid
            AND mcp.user_id      = p_user_id
            AND mcp.period_key   = v_effective_period
            AND mcp.completed    = TRUE
        ) THEN
          v_all_complete := FALSE;
          EXIT;
        END IF;
      ELSE
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress mcp
          WHERE mcp.condition_id = v_cond_done.cid
            AND mcp.user_id      = p_user_id
            AND mcp.period_key   IS NULL
            AND mcp.completed    = TRUE
        ) THEN
          v_all_complete := FALSE;
          EXIT;
        END IF;
      END IF;
    END LOOP;

    CONTINUE WHEN NOT v_all_complete;

    -- ── Step e: credit reward + record credited flag ───────────────────
    PERFORM public._credit_wallet(p_user_id, v_condition.reward_type, v_condition.reward_amount);

    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, completed, completed_at, period_key)
      VALUES (v_condition.mission_id, p_user_id, 1, TRUE, now(), v_effective_period)
      ON CONFLICT (mission_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET completed = TRUE, completed_at = now();
    ELSE
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, completed, completed_at, period_key)
      VALUES (v_condition.mission_id, p_user_id, 1, TRUE, now(), NULL)
      ON CONFLICT (mission_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET completed = TRUE, completed_at = now();
    END IF;

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('mission_complete', p_user_id,
      jsonb_build_object(
        'mission_id',    v_condition.mission_id,
        'mission_type',  v_condition.mission_type,
        'reward_type',   v_condition.reward_type,
        'reward_amount', v_condition.reward_amount,
        'period_key',    v_effective_period,
        'is_repeatable', v_condition.is_repeatable,
        'campaign_id',   v_condition.campaign_id
      )
    );

    -- ── Step f: repeatable reset ──────────────────────────────────────
    IF v_condition.is_repeatable THEN
      IF v_effective_period IS NOT NULL THEN
        DELETE FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key = v_effective_period;
        DELETE FROM public.mission_condition_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key = v_effective_period;
      ELSE
        DELETE FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key IS NULL;
        DELETE FROM public.mission_condition_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key IS NULL;
      END IF;
    END IF;

  END LOOP;
END;
$$;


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


CREATE OR REPLACE FUNCTION public.is_weak_pin(p_pin text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT p_pin = ANY(ARRAY[
    '000000', '111111', '222222', '333333', '444444',
    '555555', '666666', '777777', '888888', '999999',
    '123456', '234567', '345678', '456789', '654321',
    '012345', '987654', '000123', '999000'
  ]);
$$;


CREATE OR REPLACE FUNCTION public.mask_phone(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p IS NULL OR length(p) < 9 THEN p
    ELSE left(p, 5) || '***' || right(p, 4)
  END;
$$;


CREATE OR REPLACE FUNCTION public.preview_qr_with_pin(
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  locked_until       timestamptz,
  attempts_remaining integer,
  token_reward       integer,
  stamp_reward       integer,
  merchant_id        uuid,
  merchant_name      text,
  campaign_id        uuid,
  campaign_title     text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qr            RECORD;
  v_sec           RECORD;
  v_mapping       RECORD;
  v_max_attempts  integer;
  v_lockout_mins  integer;
  v_new_count     integer;
  v_token_reward  integer := 1;
  v_merchant_id   uuid    := NULL;
  v_merch_name    text    := NULL;
  v_campaign_id   uuid    := NULL;
  v_camp_title    text    := NULL;
BEGIN
  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Look up QR master record
  SELECT id, is_used INTO v_qr
  FROM public.qr_master
  WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
                        NULL::integer, NULL::integer,
                        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::timestamptz, NULL::integer,
                        NULL::integer, NULL::integer,
                        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  -- Load security row
  SELECT id, pin, failed_attempt_count, locked_until INTO v_sec
  FROM public.qr_security
  WHERE qr_code = p_qr_code;

  -- Check lockout
  IF v_sec.locked_until IS NOT NULL AND v_sec.locked_until > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, v_sec.locked_until, 0::integer,
                        NULL::integer, NULL::integer,
                        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  -- Validate PIN
  IF p_pin <> v_sec.pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;

    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now(),
        locked_until         = now() + (v_lockout_mins || ' minutes')::interval
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'pin_locked'::text,
        (now() + (v_lockout_mins || ' minutes')::interval)::timestamptz,
        0::integer,
        NULL::integer, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    ELSE
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now()
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'invalid_pin'::text,
        NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer,
        NULL::integer, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    END IF;
    RETURN;
  END IF;

  -- PIN correct — clear stale lockout
  IF v_sec.locked_until IS NOT NULL THEN
    UPDATE public.qr_security SET locked_until = NULL WHERE id = v_sec.id;
  END IF;

  -- Look up merchant mapping
  SELECT
    qmm.token_reward,
    qmm.merchant_id,
    m.name        AS merchant_name,
    qmm.campaign_id,
    c.title       AS campaign_title
  INTO v_mapping
  FROM public.qr_merchant_mapping qmm
  LEFT JOIN public.merchants  m ON m.id = qmm.merchant_id
  LEFT JOIN public.campaigns  c ON c.id = qmm.campaign_id
  WHERE qmm.qr_code = p_qr_code
    AND qmm.status  = 'active';

  IF FOUND THEN
    v_token_reward := v_mapping.token_reward;
    v_merchant_id  := v_mapping.merchant_id;
    v_merch_name   := v_mapping.merchant_name;
    v_campaign_id  := v_mapping.campaign_id;
    v_camp_title   := v_mapping.campaign_title;
  END IF;

  RETURN QUERY SELECT
    'valid'::text,
    NULL::timestamptz,
    (v_max_attempts - v_sec.failed_attempt_count)::integer,
    v_token_reward::integer,
    1::integer,
    v_merchant_id,
    v_merch_name,
    v_campaign_id,
    v_camp_title;
END;
$$;


CREATE OR REPLACE FUNCTION public.redeem_reward(
  p_user_id   uuid,
  p_reward_id uuid,
  p_quantity  integer DEFAULT 1
)
RETURNS TABLE (
  result          text,
  points_spent    integer,
  stock_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_reward     RECORD;
  v_wallet     RECORD;
  v_total_cost integer;
  v_expires_at timestamptz;
  v_code       text;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT id, name, points_required, stock_remaining, is_active,
         expiry_type, expiry_days, expiry_fixed_date
  INTO v_reward
  FROM public.reward_catalog
  WHERE id = p_reward_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer; RETURN;
  END IF;
  IF NOT v_reward.is_active THEN
    RETURN QUERY SELECT 'not_active'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;
  IF v_reward.stock_remaining < p_quantity THEN
    RETURN QUERY SELECT 'out_of_stock'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;

  v_total_cost := v_reward.points_required * p_quantity;

  SELECT points INTO v_wallet FROM public.wallet WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.points < v_total_cost THEN
    RETURN QUERY SELECT 'insufficient_points'::text, NULL::integer, v_reward.stock_remaining; RETURN;
  END IF;

  UPDATE public.wallet SET points = points - v_total_cost WHERE user_id = p_user_id;
  UPDATE public.reward_catalog SET stock_remaining = stock_remaining - p_quantity WHERE id = p_reward_id;

  -- 'none' → never; fixed_date / fixed_datetime → the stored timestamp;
  -- otherwise → now() + N days.
  v_expires_at := CASE
    WHEN COALESCE(v_reward.expiry_type, 'days_after_redemption') = 'none'
      THEN NULL
    WHEN v_reward.expiry_type IN ('fixed_date', 'fixed_datetime')
      THEN v_reward.expiry_fixed_date
    ELSE now() + (COALESCE(v_reward.expiry_days, 30) || ' days')::interval
  END;

  LOOP
    v_code := 'RDM-' || upper(left(md5(gen_random_uuid()::text), 8));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.reward_redemptions WHERE redemption_code = v_code
    );
  END LOOP;

  INSERT INTO public.reward_redemptions (user_id, reward_id, points_spent, status, expires_at, redemption_code)
  VALUES (p_user_id, p_reward_id, v_total_cost, 'active', v_expires_at, v_code);

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('reward_redemption', p_user_id,
      jsonb_build_object('reward_id', p_reward_id, 'reward_name', v_reward.name,
                         'points_spent', v_total_cost, 'quantity', p_quantity,
                         'redemption_code', v_code));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'redeemed'::text, v_total_cost, (v_reward.stock_remaining - p_quantity);
END;
$$;


CREATE OR REPLACE FUNCTION public.regenerate_pin(p_qr_code text)
RETURNS TABLE (result text, new_pin text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_used   boolean;
  v_candidate text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  SELECT is_used INTO v_is_used
  FROM public.qr_master
  WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text;
    RETURN;
  END IF;

  IF v_is_used THEN
    RETURN QUERY SELECT 'already_used'::text, NULL::text;
    RETURN;
  END IF;

  -- Generate a new non-weak PIN
  LOOP
    v_candidate := lpad((floor(random() * 1000000))::bigint::text, 6, '0');
    EXIT WHEN NOT public.is_weak_pin(v_candidate);
  END LOOP;

  -- Update security row and reset lock state
  UPDATE public.qr_security
  SET
    pin                  = v_candidate,
    failed_attempt_count = 0,
    last_attempt_at      = NULL,
    locked_until         = NULL
  WHERE qr_code = p_qr_code;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'qr_claim',
    auth.uid(),
    jsonb_build_object(
      'admin_action', 'pin_regenerated',
      'qr_code',      p_qr_code
    )
  );

  RETURN QUERY SELECT 'regenerated'::text, v_candidate;
END;
$$;


CREATE OR REPLACE FUNCTION public.register_new_user(
  p_user_id          uuid,
  p_phone            text,
  p_full_name        text    DEFAULT NULL,
  p_email            text    DEFAULT NULL,
  p_referred_by_code text    DEFAULT NULL,
  p_first_name       text    DEFAULT NULL,
  p_last_name        text    DEFAULT NULL,
  p_date_of_birth    date    DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referral_code text;
  v_referred_by   uuid;
  v_first         text := public.title_case(p_first_name);
  v_last          text := public.title_case(p_last_name);
  v_full_name     text;
  v_cfg           public.referral_config%ROWTYPE;
  v_referrer      RECORD;
  v_eligible      boolean := false;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RETURN;
  END IF;

  v_full_name := COALESCE(
    NULLIF(trim(concat_ws(' ', v_first, v_last)), ''),
    public.title_case(p_full_name)
  );
  IF v_full_name IS NULL THEN RAISE EXCEPTION 'name_required'; END IF;
  IF p_phone IS NULL OR trim(p_phone) = '' THEN RAISE EXCEPTION 'phone_required'; END IF;

  LOOP
    v_referral_code := upper(left(md5(gen_random_uuid()::text), 8));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.users WHERE referral_code = v_referral_code);
  END LOOP;

  IF p_referred_by_code IS NOT NULL AND trim(p_referred_by_code) != '' THEN
    SELECT id INTO v_referred_by
    FROM public.users
    WHERE referral_code = upper(trim(p_referred_by_code)) AND id <> p_user_id;
  END IF;

  INSERT INTO public.users (
    id, full_name, first_name, last_name, date_of_birth, phone, email,
    role, tier, referral_code, referred_by, welcome_ticket_claimed
  ) VALUES (
    p_user_id, v_full_name, v_first, v_last, p_date_of_birth, trim(p_phone), p_email,
    'consumer', 'rookie', v_referral_code, v_referred_by, TRUE
  );

  INSERT INTO public.wallet (user_id, tickets) VALUES (p_user_id, 1);

  -- ── Referral rewards (both sides), from config + limits ──────────────────────
  IF v_referred_by IS NOT NULL THEN
    SELECT * INTO v_cfg FROM public.referral_config WHERE id = 1;
    SELECT first_name, full_name, phone INTO v_referrer FROM public.users WHERE id = v_referred_by;

    v_eligible := COALESCE(v_cfg.enabled, true)
      AND (v_cfg.max_referrals_per_user IS NULL
           OR (SELECT count(*) FROM public.referrals WHERE referrer_id = v_referred_by) < v_cfg.max_referrals_per_user)
      AND (v_cfg.daily_referral_limit IS NULL
           OR (SELECT count(*) FROM public.referrals
               WHERE referrer_id = v_referred_by AND created_at >= date_trunc('day', now())) < v_cfg.daily_referral_limit);

    IF v_eligible THEN
      IF v_cfg.referrer_points  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'points',  v_cfg.referrer_points); END IF;
      IF v_cfg.referrer_tokens  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'tokens',  v_cfg.referrer_tokens); END IF;
      IF v_cfg.referrer_tickets > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'tickets', v_cfg.referrer_tickets); END IF;
      IF v_cfg.referrer_stamps  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'stamps',  v_cfg.referrer_stamps); END IF;

      IF v_cfg.referee_points  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'points',  v_cfg.referee_points); END IF;
      IF v_cfg.referee_tokens  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'tokens',  v_cfg.referee_tokens); END IF;
      IF v_cfg.referee_tickets > 0 THEN PERFORM public._credit_wallet(p_user_id, 'tickets', v_cfg.referee_tickets); END IF;
      IF v_cfg.referee_stamps  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'stamps',  v_cfg.referee_stamps); END IF;
    END IF;

    INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, status, referrer_rewarded, new_user_rewarded)
    VALUES (v_referred_by, p_user_id, upper(trim(p_referred_by_code)),
            CASE WHEN v_eligible THEN 'rewarded' ELSE 'pending' END, v_eligible, v_eligible)
    ON CONFLICT (referred_user_id) DO NOTHING;

    PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('referral', v_referred_by, jsonb_build_object(
      'role', 'referrer',
      'referred_user_id', p_user_id,
      'referred_first_name', COALESCE(v_first, split_part(v_full_name, ' ', 1)),
      'referred_phone_masked', public.mask_phone(trim(p_phone)),
      'referral_code', upper(trim(p_referred_by_code)),
      'points',  CASE WHEN v_eligible THEN v_cfg.referrer_points  ELSE 0 END,
      'tokens',  CASE WHEN v_eligible THEN v_cfg.referrer_tokens  ELSE 0 END,
      'tickets', CASE WHEN v_eligible THEN v_cfg.referrer_tickets ELSE 0 END,
      'stamps',  CASE WHEN v_eligible THEN v_cfg.referrer_stamps  ELSE 0 END
    ));

    IF v_eligible AND (COALESCE(v_cfg.referee_points,0) + COALESCE(v_cfg.referee_tokens,0)
                       + COALESCE(v_cfg.referee_tickets,0) + COALESCE(v_cfg.referee_stamps,0)) > 0 THEN
      INSERT INTO public.analytics (event_type, user_id, metadata)
      VALUES ('referral', p_user_id, jsonb_build_object(
        'role', 'referee',
        'referrer_first_name', COALESCE(v_referrer.first_name, split_part(v_referrer.full_name, ' ', 1)),
        'referrer_phone_masked', public.mask_phone(v_referrer.phone),
        'points',  v_cfg.referee_points,
        'tokens',  v_cfg.referee_tokens,
        'tickets', v_cfg.referee_tickets,
        'stamps',  v_cfg.referee_stamps
      ));
    END IF;
  END IF;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES ('login', p_user_id, jsonb_build_object('new_user', true, 'referred_by', v_referred_by));
END;
$$;


CREATE OR REPLACE FUNCTION public.reset_consumer_demo()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id
  FROM public.users
  WHERE phone = '+60139991122';

  -- Demo user has not registered yet — nothing to reset
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  -- Reset wallet balances
  UPDATE public.wallet
  SET points = 5000, tokens = 20, tickets = 20, stamps = 30
  WHERE user_id = v_user_id;

  -- Reset tier to Captain
  UPDATE public.users
  SET tier = 'captain'
  WHERE id = v_user_id;

  -- Reset QR codes to unused (allows re-scanning during demos)
  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE code IN ('DABO-900001', 'DABO-900002');

  -- Clear PIN lockouts
  UPDATE public.qr_security
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = NULL
  WHERE qr_code IN ('DABO-900001', 'DABO-900002');

  -- Clear transactional history for the demo user
  DELETE FROM public.campaign_entries WHERE user_id = v_user_id;
  DELETE FROM public.spin_history      WHERE user_id = v_user_id;
  DELETE FROM public.claim_history     WHERE user_id = v_user_id;
  DELETE FROM public.mission_progress  WHERE user_id = v_user_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.reset_pin_lock(p_qr_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.qr_master WHERE code = p_qr_code) THEN
    RAISE EXCEPTION 'qr_not_found: %', p_qr_code;
  END IF;

  UPDATE public.qr_security
  SET
    failed_attempt_count = 0,
    last_attempt_at      = NULL,
    locked_until         = NULL
  WHERE qr_code = p_qr_code;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'qr_claim',        -- closest available event type; metadata distinguishes
    auth.uid(),
    jsonb_build_object(
      'admin_action', 'pin_lock_reset',
      'qr_code',      p_qr_code
    )
  );
END;
$$;


CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


CREATE OR REPLACE FUNCTION public.spin_wheel(p_user_id uuid)
RETURNS TABLE (
  result        text,
  reward_type   text,
  reward_amount integer,
  segment_label text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_segment     RECORD;
  v_total_wt    integer := 0;
  v_random      integer;
  v_cumulative  integer := 0;
  v_winner_type text;
  v_winner_amt  integer;
  v_winner_lbl  text;
  v_debited     boolean;
BEGIN
  -- Caller must be who they claim
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Debit 1 token (acquires wallet row lock internally)
  v_debited := public._debit_wallet(p_user_id, 'tokens', 1);

  IF NOT v_debited THEN
    RETURN QUERY SELECT
      'insufficient_tokens'::text,
      NULL::text, NULL::integer, NULL::text;
    RETURN;
  END IF;

  -- Compute total weight of active segments
  SELECT COALESCE(SUM(w.weight), 0) INTO v_total_wt
  FROM public.spin_segments w
  WHERE w.is_active = TRUE;

  IF v_total_wt = 0 THEN
    -- No active segments — refund the token and return a proper result row
    PERFORM public._credit_wallet(p_user_id, 'tokens', 1);
    RETURN QUERY SELECT
      'no_active_spin_segments'::text,
      NULL::text, NULL::integer, NULL::text;
    RETURN;
  END IF;

  -- Weighted random selection
  v_random := floor(random() * v_total_wt)::integer;

  FOR v_segment IN
    SELECT ss.label, ss.reward_type AS rtype, ss.reward_amount AS ramount, ss.weight
    FROM public.spin_segments ss
    WHERE ss.is_active = TRUE
    ORDER BY ss.id
  LOOP
    v_cumulative := v_cumulative + v_segment.weight;
    IF v_random < v_cumulative THEN
      v_winner_type := v_segment.rtype;
      v_winner_amt  := v_segment.ramount;
      v_winner_lbl  := v_segment.label;
      EXIT;
    END IF;
  END LOOP;

  -- Credit the winning reward
  PERFORM public._credit_wallet(p_user_id, v_winner_type, v_winner_amt);

  -- Record spin history (non-fatal — FK or constraint failure must not block the reward)
  BEGIN
    INSERT INTO public.spin_history (user_id, tokens_spent, reward_type, reward_amount)
    VALUES (p_user_id, 1, v_winner_type, v_winner_amt);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'spin',
      p_user_id,
      jsonb_build_object(
        'reward_type',   v_winner_type,
        'reward_amount', v_winner_amt,
        'segment',       v_winner_lbl
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Advance progress for active spin_wheel missions (non-fatal)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'spin_wheel', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT
    'spun'::text,
    v_winner_type,
    v_winner_amt,
    v_winner_lbl;
END;
$$;


CREATE OR REPLACE FUNCTION public.streak_day_reward(p_streak_day integer)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_config  jsonb;
  v_day_key text;
  v_reward  integer;
BEGIN
  SELECT value::jsonb INTO v_config
  FROM public.system_config
  WHERE key = 'daily_streak_rewards';

  IF v_config IS NULL THEN
    -- Fallback default schedule
    v_config := '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}'::jsonb;
  END IF;

  -- Map to 1–7 cycle
  v_day_key := 'day_' || (((p_streak_day - 1) % 7) + 1)::text;
  v_reward  := coalesce((v_config ->> v_day_key)::integer, 1);

  RETURN v_reward;
END;
$$;


CREATE OR REPLACE FUNCTION public.title_case(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(
    string_agg(upper(left(w, 1)) || lower(substr(w, 2)), ' ' ORDER BY ord),
    ''
  )
  FROM unnest(
    regexp_split_to_array(trim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), ' ')
  ) WITH ORDINALITY AS t(w, ord)
  WHERE w <> '';
$$;


CREATE OR REPLACE FUNCTION public.to_dabo_serial(n bigint)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lpad((n / 10000)::text, 4, '0') || '-' || lpad((n % 10000)::text, 4, '0');
$$;




CREATE OR REPLACE FUNCTION public.get_qr_batch_export_page(
  p_batch_id uuid,
  p_limit    integer,
  p_offset   integer
)
RETURNS TABLE (code text, pin text)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT m.code, s.pin
  FROM   public.qr_master   m
  JOIN   public.qr_security s ON s.qr_code = m.code
  WHERE  m.batch_id = p_batch_id
  ORDER  BY m.code
  LIMIT  p_limit
  OFFSET p_offset;
$$;

GRANT EXECUTE ON FUNCTION public.get_qr_batch_export_page(uuid, integer, integer)
  TO service_role, authenticated;


CREATE OR REPLACE FUNCTION public.generate_qr_export(p_batch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_service_key   text;
  v_qr_base_url   text;
  v_edge_base_url text;
  v_batch         record;
  v_start_fmt     text;
  v_end_fmt       text;
  v_row_count     bigint;
  v_csv           text;
BEGIN
  SET LOCAL row_security = OFF;
  SET LOCAL work_mem = '256MB';

  -- ── 1. Load config ─────────────────────────────────────────────────────
  SELECT value INTO v_service_key   FROM public.system_config WHERE key = 'service_role_key';
  SELECT value INTO v_qr_base_url   FROM public.system_config WHERE key = 'qr_base_url';
  SELECT value INTO v_edge_base_url FROM public.system_config WHERE key = 'edge_function_base_url';

  IF v_service_key IS NULL OR v_service_key = '' THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'service_role_key not set in system_config' WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'service_role_key not configured');
  END IF;

  IF v_edge_base_url IS NULL OR v_edge_base_url LIKE '%<project-ref>%' THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'edge_function_base_url not configured in system_config' WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'edge_function_base_url not configured');
  END IF;

  v_qr_base_url := COALESCE(NULLIF(trim(v_qr_base_url), ''), 'https://app.daborewards.com');

  -- ── 2. Batch info ──────────────────────────────────────────────────────
  SELECT start_sequence, end_sequence INTO v_batch
  FROM public.qr_batches WHERE id = p_batch_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'batch not found');
  END IF;

  v_start_fmt := lpad((v_batch.start_sequence / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.start_sequence % 10000)::text, 4, '0');
  v_end_fmt   := lpad((v_batch.end_sequence   / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.end_sequence   % 10000)::text, 4, '0');

  -- ── 3. Verify rows exist ───────────────────────────────────────────────
  SELECT COUNT(*) INTO v_row_count
  FROM public.qr_master   m
  JOIN public.qr_security s ON s.qr_code = m.code
  WHERE m.batch_id = p_batch_id;

  IF v_row_count = 0 THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'No QR codes found for batch' WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'empty batch');
  END IF;

  -- ── 4. Build full CSV in Postgres ──────────────────────────────────────
  SELECT
    'QR URL,Serial,PIN' || chr(13) || chr(10) ||
    string_agg(
      '"' || (v_qr_base_url || '/q/' || m.code) || '",'
      || '"' || m.code || '",'
      || '"' || s.pin  || '"',
      chr(13) || chr(10)
      ORDER BY m.code
    )
  INTO v_csv
  FROM public.qr_master   m
  JOIN public.qr_security s ON s.qr_code = m.code
  WHERE m.batch_id = p_batch_id;

  IF v_csv IS NULL THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'string_agg returned NULL for ' || v_row_count || ' rows'
    WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'string_agg null', 'row_count', v_row_count);
  END IF;

  -- ── 5. Store CSV + signal Edge Function to upload ──────────────────────
  UPDATE public.qr_batches
  SET csv_data          = v_csv,
      generation_status = 'generating',
      error_message     = NULL
  WHERE id = p_batch_id;

  PERFORM net.http_post(
    url     := v_edge_base_url || '/generate-qr-images',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || v_service_key
    ),
    body    := jsonb_build_object('batch_id', p_batch_id, 'action', 'upload'),
    timeout_milliseconds := 10000
  );

  RETURN jsonb_build_object('ok', true, 'row_count', v_row_count,
                             'range', v_start_fmt || '_to_' || v_end_fmt);
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_qr_export(uuid)
  TO authenticated, service_role;

-- =============================================================
-- TRIGGERS
-- =============================================================

DROP TRIGGER IF EXISTS consumer_demo_wallet_init ON public.wallet;
CREATE TRIGGER consumer_demo_wallet_init
  AFTER INSERT ON public.wallet
  FOR EACH ROW
  EXECUTE FUNCTION public._consumer_demo_wallet_setup();

DROP TRIGGER IF EXISTS system_config_set_updated_at ON public.system_config;
CREATE TRIGGER system_config_set_updated_at
  BEFORE UPDATE ON public.system_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS tiers_set_updated_at ON public.tiers;
CREATE OR REPLACE TRIGGER tiers_set_updated_at
  BEFORE UPDATE ON public.tiers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_clear_qr_master_before_user_delete ON public.users;
CREATE TRIGGER trg_clear_qr_master_before_user_delete
  BEFORE DELETE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_qr_master_on_user_delete();

DROP TRIGGER IF EXISTS trg_sheet_sync_config_updated_at ON public.sheet_sync_config;
CREATE TRIGGER trg_sheet_sync_config_updated_at
  BEFORE UPDATE ON public.sheet_sync_config
  FOR EACH ROW EXECUTE FUNCTION public._touch_sheet_sync_config();

DROP TRIGGER IF EXISTS users_set_updated_at ON public.users;
CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS wallet_set_updated_at ON public.wallet;
CREATE TRIGGER wallet_set_updated_at
  BEFORE UPDATE ON public.wallet
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();



-- =============================================================
-- GRANTS
-- =============================================================

-- Public-facing tables (anon readable)
GRANT SELECT ON public.campaigns    TO anon;
GRANT SELECT ON public.merchants    TO anon;
GRANT SELECT ON public.prizes       TO anon;
GRANT SELECT ON public.sponsored_ads  TO anon, authenticated;
GRANT SELECT ON public.reward_catalog TO anon, authenticated;
GRANT SELECT ON public.referrals      TO authenticated;
GRANT SELECT ON public.reward_redemptions TO authenticated;
GRANT SELECT ON public.daily_streaks  TO authenticated;
GRANT SELECT ON public.campaign_prizes TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.campaign_prizes TO authenticated;

-- Private helper functions (SECURITY DEFINER, no public grant)
REVOKE EXECUTE ON FUNCTION public._credit_wallet(uuid, text, numeric)  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public._debit_wallet(uuid, text, integer)   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_weak_pin(text)                    FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_system_config_int(text, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_tier_multiplier(uuid)            FROM PUBLIC;

-- Consumer RPCs
GRANT  EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text, text, text, date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text, text, text, date) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.spin_wheel(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.spin_wheel(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.complete_mission(uuid, uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.complete_mission(uuid, uuid, text) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.redeem_reward(uuid, uuid, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.redeem_reward(uuid, uuid, integer) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.get_user_redemptions(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_user_redemptions(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.claim_daily_streak(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_daily_streak(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.get_streak_status(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_streak_status(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.streak_day_reward(integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.streak_day_reward(integer) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_referral_rewards()        TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_referral_invite(text)     TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.title_case(text)              TO anon, authenticated;

-- Admin RPCs
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.draw_campaign_winner(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.draw_campaign_winner(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.import_merchant_mapping(jsonb, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.import_merchant_mapping(jsonb, uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.regenerate_pin(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.regenerate_pin(text) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.reset_pin_lock(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_pin_lock(text) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.get_tier_for_stamps(integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_tier_for_stamps(integer) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, integer, integer, integer, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, integer, integer, integer, integer) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_reset_user(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_reset_user(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_delete_user(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_list_redemptions(integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_list_redemptions(integer) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text, uuid, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_redemption_status(uuid, text, uuid, boolean) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_upsert_campaign_prize(uuid, uuid, text, integer, integer, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_upsert_campaign_prize(uuid, uuid, text, integer, integer, uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_delete_campaign_prize(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_delete_campaign_prize(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_get_referral_config() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_get_referral_config() FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.admin_update_referral_config(boolean,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_referral_config(boolean,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.get_merchant_scan_leaderboard(integer) TO authenticated;
GRANT  EXECUTE ON FUNCTION public.get_city_distribution(integer)          TO authenticated;
GRANT  EXECUTE ON FUNCTION public.get_state_distribution(integer)         TO authenticated;
GRANT  EXECUTE ON FUNCTION public.get_campaign_scan_performance()         TO authenticated;
GRANT  EXECUTE ON FUNCTION public.get_location_consent_stats()            TO authenticated;
GRANT  EXECUTE ON FUNCTION public.get_daily_scan_data(integer)            TO authenticated;
GRANT  EXECUTE ON FUNCTION public.get_hourly_scan_data(integer)           TO authenticated;
GRANT  EXECUTE ON FUNCTION public.get_repeat_scan_count()                 TO authenticated;

GRANT  EXECUTE ON FUNCTION public.get_tier_multiplier(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_tier_multiplier(uuid) FROM PUBLIC;

GRANT  EXECUTE ON FUNCTION public.reset_consumer_demo() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_consumer_demo() FROM PUBLIC;

-- =============================================================
-- STORAGE BUCKETS
-- =============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('user-avatars', 'user-avatars', true, 5242880,
  ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp'];

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('campaigns',      'campaigns',      true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('ads',            'ads',            true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('merchant-media', 'merchant-media', true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('rewards',        'rewards',        true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('prizes',         'prizes',         true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('missions',       'missions',       true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('qr-exports',     'qr-exports',     false, 52428800, ARRAY['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/zip']),
  ('qr-images',      'qr-images',      false, 52428800, ARRAY['image/png','image/svg+xml','application/zip'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- =============================================================
-- STORAGE POLICIES
-- =============================================================

-- user-avatars
DROP POLICY IF EXISTS "user_avatars_public_read" ON storage.objects;
CREATE POLICY "user_avatars_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'user-avatars');

DROP POLICY IF EXISTS "user_avatars_self_insert" ON storage.objects;
CREATE POLICY "user_avatars_self_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = 'avatars');

DROP POLICY IF EXISTS "user_avatars_self_update" ON storage.objects;
CREATE POLICY "user_avatars_self_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = 'avatars');

-- campaigns, ads, merchant-media, rewards, prizes, missions (admin write, public read)
DO $$
DECLARE b text;
BEGIN
  FOREACH b IN ARRAY ARRAY['campaigns','ads','merchant-media','rewards','prizes','missions'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "public_read_%s" ON storage.objects;
CREATE POLICY "public_read_%s" ON storage.objects FOR SELECT USING (bucket_id = %L)', b, b);
    EXECUTE format('DROP POLICY IF EXISTS "auth_insert_%s" ON storage.objects;
CREATE POLICY "auth_insert_%s" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = %L)', b, b);
    EXECUTE format('DROP POLICY IF EXISTS "auth_update_%s" ON storage.objects;
CREATE POLICY "auth_update_%s" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = %L)', b, b);
    EXECUTE format('DROP POLICY IF EXISTS "auth_delete_%s" ON storage.objects;
CREATE POLICY "auth_delete_%s" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = %L)', b, b);
  END LOOP;
END $$;

-- qr-exports, qr-images (admin only)
DO $$
DECLARE b text;
BEGIN
  FOREACH b IN ARRAY ARRAY['qr-exports','qr-images'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "admin_all_%s" ON storage.objects;
CREATE POLICY "admin_all_%s" ON storage.objects FOR ALL TO authenticated USING (bucket_id = %L AND public.is_admin())', b, b);
  END LOOP;
END $$;

-- =============================================================
-- SEED DATA
-- =============================================================

INSERT INTO public.system_config (key, value, description) VALUES
  ('pin_max_attempts',    '5',  'Failed PIN attempts before lockout'),
  ('pin_lockout_minutes', '15', 'Lockout duration in minutes'),
  ('qr_sequence_current', '0',  'Monotonic counter — last allocated QR serial number'),
  ('edge_function_base_url',
   'https://<project-ref>.supabase.co/functions/v1',
   'Base URL for Edge Functions. Replace <project-ref> before use. No trailing slash.'),
  ('service_role_key', '', 'Service role key for pg_net → Edge Function calls. Set after deploy.'),
  ('qr_base_url', 'https://app.daborewards.com', 'Base URL encoded in QR sticker images.'),
  ('daily_streak_rewards',
   '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}',
   'JSON map: day_N → tokens awarded on that day of the 7-day streak cycle.')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.spin_segments (label, reward_type, reward_amount, weight, is_active) VALUES
  ('50 Points',  'points',  50,  30, TRUE),
  ('100 Points', 'points',  100, 20, TRUE),
  ('200 Points', 'points',  200, 10, TRUE),
  ('1 Token',    'tokens',  1,   25, TRUE),
  ('2 Tokens',   'tokens',  2,   10, TRUE),
  ('1 Ticket',   'tickets', 1,    5, TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO public.tiers (name, slug, min_stamps, token_multiplier, description, benefits, icon, color_hex, sort_order)
VALUES
  ('Rookie',  'rookie',  0,   1.0,
   'Starting tier for all new members',
   ARRAY['Access to all active campaigns', 'Standard QR scanning rewards (1× tokens)', 'Daily streak bonuses', 'Full reward catalog access'],
   '🌱', '#9A9A9A', 1),
  ('Scout',   'scout',   10,  1.5,
   'Unlocks after 10 stamps',
   ARRAY['All Rookie benefits', 'Scout-exclusive campaigns', 'Priority notifications', '1.5× token multiplier on QR scans'],
   '⚡', '#52B4F7', 2),
  ('Captain', 'captain', 30,  2.0,
   'Unlocks after 30 stamps',
   ARRAY['All Scout benefits', 'Early access to partner campaigns', 'Double entries on launch days', '2× token multiplier on QR scans'],
   '🏆', '#FEBF46', 3),
  ('Elite',   'elite',   100, 3.0,
   'Unlocks after 100 stamps — maximum tier',
   ARRAY['All Captain benefits', 'VIP campaign access', '3× token multiplier on QR scans', 'Priority support'],
   '👑', '#9A4EF9', 4)
ON CONFLICT (slug) DO UPDATE SET
  token_multiplier = EXCLUDED.token_multiplier,
  min_stamps       = EXCLUDED.min_stamps,
  benefits         = EXCLUDED.benefits,
  description      = EXCLUDED.description,
  icon             = EXCLUDED.icon,
  color_hex        = EXCLUDED.color_hex,
  sort_order       = EXCLUDED.sort_order;

INSERT INTO public.referral_config (id, enabled, referrer_points, referee_points) VALUES
  (1, true, 100, 50)
ON CONFLICT (id) DO NOTHING;
