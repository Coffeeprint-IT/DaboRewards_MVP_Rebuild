-- =============================================================
-- Phase 6: Location intelligence + scan analytics
-- =============================================================
-- 1. scan_history           — per-claim audit row with location
-- 2. outlet_zones           — future-ready outlet inference schema
-- 3. preview_qr_with_pin    — extend to return merchant_id + campaign_id
-- 4. Analytics RPCs         — admin leaderboard, distribution, consent
-- =============================================================

-- ─── 1. scan_history ──────────────────────────────────────────────────────────

CREATE TABLE public.scan_history (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid        REFERENCES public.users(id) ON DELETE SET NULL,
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

CREATE INDEX idx_scan_history_user_id       ON public.scan_history (user_id);
CREATE INDEX idx_scan_history_merchant_id   ON public.scan_history (merchant_id);
CREATE INDEX idx_scan_history_campaign_id   ON public.scan_history (campaign_id);
CREATE INDEX idx_scan_history_created_at    ON public.scan_history (created_at DESC);
CREATE INDEX idx_scan_history_location_src  ON public.scan_history (location_source);
CREATE INDEX idx_scan_history_city          ON public.scan_history (city);
CREATE INDEX idx_scan_history_state         ON public.scan_history (state);

-- ─── 2. outlet_zones (future-ready schema — no inference logic yet) ───────────

CREATE TABLE public.outlet_zones (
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

CREATE INDEX idx_outlet_zones_merchant_id ON public.outlet_zones (merchant_id);

-- ─── 3. RLS ───────────────────────────────────────────────────────────────────

ALTER TABLE public.scan_history  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outlet_zones  ENABLE ROW LEVEL SECURITY;

-- scan_history: consumers see own rows; insert own rows; admin sees all
CREATE POLICY scan_history_consumer_select ON public.scan_history
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY scan_history_consumer_insert ON public.scan_history
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY scan_history_admin_all ON public.scan_history
  FOR ALL USING (public.is_admin());

-- outlet_zones: read-only for authenticated; admin manages
CREATE POLICY outlet_zones_authenticated_select ON public.outlet_zones
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY outlet_zones_admin_all ON public.outlet_zones
  FOR ALL USING (public.is_admin());

-- ─── 4. Extend preview_qr_with_pin to return merchant_id + campaign_id ────────
-- We RECREATE (drop + create) because Postgres requires matching return types
-- when replacing a function whose RETURNS TABLE definition changes.

DROP FUNCTION IF EXISTS public.preview_qr_with_pin(text, text);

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

REVOKE EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) TO anon, authenticated;

-- ─── 5. Analytics RPCs (admin) ────────────────────────────────────────────────

-- 5a. Merchant scan leaderboard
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

REVOKE EXECUTE ON FUNCTION public.get_merchant_scan_leaderboard(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_merchant_scan_leaderboard(integer) TO authenticated;

-- 5b. City distribution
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

REVOKE EXECUTE ON FUNCTION public.get_city_distribution(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_city_distribution(integer) TO authenticated;

-- 5c. State distribution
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

REVOKE EXECUTE ON FUNCTION public.get_state_distribution(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_state_distribution(integer) TO authenticated;

-- 5d. Campaign scan performance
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

REVOKE EXECUTE ON FUNCTION public.get_campaign_scan_performance() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_campaign_scan_performance() TO authenticated;

-- 5e. Location consent stats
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

REVOKE EXECUTE ON FUNCTION public.get_location_consent_stats() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_location_consent_stats() TO authenticated;

-- 5f. Daily scan data (last N days)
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

REVOKE EXECUTE ON FUNCTION public.get_daily_scan_data(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_daily_scan_data(integer) TO authenticated;

-- 5g. Hourly scan data (last N days, bucketed by hour)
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

REVOKE EXECUTE ON FUNCTION public.get_hourly_scan_data(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_hourly_scan_data(integer) TO authenticated;

-- 5h. Repeat scan detection (users who scanned more than once within 24h window)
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

REVOKE EXECUTE ON FUNCTION public.get_repeat_scan_count() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_repeat_scan_count() TO authenticated;
