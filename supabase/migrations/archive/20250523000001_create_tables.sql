-- =============================================================
-- Migration 001: Create all tables
-- Dependency order: users → wallet → merchants → scan_locations
--   → prizes → qr_batches → qr_master → qr_security → campaigns
--   → missions → claim_history → campaign_entries → mission_progress
--   → spin_segments → spin_history → analytics → reports
--   → qr_merchant_mapping → system_config
-- =============================================================

-- Auto-update trigger function (shared by users, wallet, system_config)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- =============================================================
-- 1. users
-- Extension row for auth.users. Created by register_new_user RPC.
-- =============================================================
CREATE TABLE public.users (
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

CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================
-- 2. wallet
-- One row per user. All balance changes via RPCs only.
-- =============================================================
CREATE TABLE public.wallet (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  points      integer     NOT NULL DEFAULT 0 CHECK (points >= 0),
  tokens      integer     NOT NULL DEFAULT 0 CHECK (tokens >= 0),
  tickets     integer     NOT NULL DEFAULT 0 CHECK (tickets >= 0),
  stamps      integer     NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER wallet_set_updated_at
  BEFORE UPDATE ON public.wallet
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================
-- 3. merchants
-- =============================================================
CREATE TABLE public.merchants (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  category    text        NOT NULL,
  logo_url    text,
  is_active   boolean     NOT NULL DEFAULT TRUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- =============================================================
-- 4. scan_locations
-- Physical outlet of a merchant.
-- =============================================================
CREATE TABLE public.scan_locations (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  uuid        NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  name         text        NOT NULL,
  address      text        NOT NULL,
  city         text        NOT NULL,
  latitude     numeric,
  longitude    numeric,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- =============================================================
-- 5. prizes
-- =============================================================
CREATE TABLE public.prizes (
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

-- =============================================================
-- 6. qr_batches
-- Tracks QR generation jobs. One row per admin batch request.
-- =============================================================
CREATE TABLE public.qr_batches (
  id                       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  size                     integer     NOT NULL
                                         CHECK (size IN (100, 500, 1000, 5000, 10000, 50000, 100000)),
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
  created_at               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT qr_batches_end_gte_start
    CHECK (end_sequence >= start_sequence),
  CONSTRAINT qr_batches_size_matches_range
    CHECK ((end_sequence - start_sequence + 1) = size)
);

-- =============================================================
-- 7. qr_master
-- Global QR code registry. Codes are neutral at generation time.
-- =============================================================
CREATE TABLE public.qr_master (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code        text        NOT NULL UNIQUE
                            CHECK (code ~ '^DABO-[0-9]+$'),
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

-- =============================================================
-- 8. qr_security
-- PIN per QR code. Never exposed via consumer reads — RPC only.
-- =============================================================
CREATE TABLE public.qr_security (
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

-- =============================================================
-- 9. campaigns
-- =============================================================
CREATE TABLE public.campaigns (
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

-- =============================================================
-- 10. missions
-- =============================================================
CREATE TABLE public.missions (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  title          text        NOT NULL,
  description    text,
  type           text        NOT NULL
                               CHECK (type IN ('daily', 'weekly', 'referral', 'campaign', 'partner')),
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

-- =============================================================
-- 11. claim_history
-- Immutable audit log. No client writes.
-- =============================================================
CREATE TABLE public.claim_history (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  qr_id            uuid        NOT NULL REFERENCES public.qr_master(id) ON DELETE RESTRICT,
  merchant_id      uuid        REFERENCES public.merchants(id) ON DELETE SET NULL,
  location_id      uuid        REFERENCES public.scan_locations(id) ON DELETE SET NULL,
  campaign_id      uuid        REFERENCES public.campaigns(id) ON DELETE SET NULL,
  tokens_earned    integer     NOT NULL CHECK (tokens_earned >= 0),
  stamps_earned    integer     NOT NULL DEFAULT 1
                                 CHECK (stamps_earned = 1),
  tier_multiplier  numeric     NOT NULL DEFAULT 1.0
                                 CHECK (tier_multiplier > 0),
  claimed_at       timestamptz NOT NULL DEFAULT now()
);

-- =============================================================
-- 12. campaign_entries
-- Each row = one batch of tickets entered by a user.
-- Multiple rows per user allowed up to max_tickets_per_user total.
-- =============================================================
CREATE TABLE public.campaign_entries (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id   uuid        NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id       uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tickets_used  integer     NOT NULL CHECK (tickets_used > 0),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- =============================================================
-- 13. mission_progress
-- period_key is the reset mechanism:
--   YYYY-MM-DD for daily, YYYY-WXX for weekly, NULL for one-time
-- =============================================================
CREATE TABLE public.mission_progress (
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

-- =============================================================
-- 14. spin_segments
-- Admin-configurable wheel prizes. Weights are relative integers.
-- =============================================================
CREATE TABLE public.spin_segments (
  id             uuid     PRIMARY KEY DEFAULT gen_random_uuid(),
  label          text     NOT NULL,
  reward_type    text     NOT NULL
                            CHECK (reward_type IN ('points', 'tokens', 'tickets')),
  reward_amount  integer  NOT NULL CHECK (reward_amount > 0),
  weight         integer  NOT NULL CHECK (weight > 0),
  is_active      boolean  NOT NULL DEFAULT TRUE
);

-- =============================================================
-- 15. spin_history
-- =============================================================
CREATE TABLE public.spin_history (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tokens_spent   integer     NOT NULL DEFAULT 1 CHECK (tokens_spent > 0),
  reward_type    text        NOT NULL
                               CHECK (reward_type IN ('points', 'tokens', 'tickets')),
  reward_amount  integer     NOT NULL CHECK (reward_amount > 0),
  spun_at        timestamptz NOT NULL DEFAULT now()
);

-- =============================================================
-- 16. analytics
-- Raw event log. Feeds all charts and reports.
-- =============================================================
CREATE TABLE public.analytics (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type  text        NOT NULL
                            CHECK (event_type IN (
                              'qr_claim', 'spin', 'mission_complete',
                              'campaign_entry', 'referral', 'login'
                            )),
  user_id     uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  metadata    jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- =============================================================
-- 17. reports
-- =============================================================
CREATE TABLE public.reports (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type   text        NOT NULL
                              CHECK (report_type IN ('user', 'scan', 'campaign', 'revenue', 'custom')),
  generated_by  uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  file_url      text,
  parameters    jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- =============================================================
-- 18. qr_merchant_mapping
-- Binds neutral QR codes to merchants/campaigns. Loaded via CSV import.
-- stamp_reward is always 1 — enforced by CHECK constraint.
-- =============================================================
CREATE TABLE public.qr_merchant_mapping (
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

-- =============================================================
-- 19. system_config
-- Admin-configurable runtime constants. Read by RPCs at execution time.
-- =============================================================
CREATE TABLE public.system_config (
  key          text        PRIMARY KEY,
  value        text        NOT NULL,
  description  text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER system_config_set_updated_at
  BEFORE UPDATE ON public.system_config
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
