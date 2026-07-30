-- =============================================================
-- Phase 7: Google Sheet merchant binding sync
-- =============================================================
-- 1. sheet_sync_config   — one row per linked Google Sheet
-- 2. sheet_sync_log      — per-run audit with error details
-- 3. RLS policies
-- 4. Auto-sync cron note (requires pg_cron extension)
-- =============================================================
-- Token rule reminder:
--   sheet stores BASE token_reward (e.g. 1)
--   claim_qr applies get_tier_multiplier(user_id)   → always 1.0 (Rookie MVP)
--   stamp_reward always 1 (constraint enforced by qr_merchant_mapping CHECK)
-- =============================================================

-- ─── 1. sheet_sync_config ─────────────────────────────────────────────────────

CREATE TABLE public.sheet_sync_config (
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

-- Only one active config expected for MVP (admin manages a single sheet)
CREATE UNIQUE INDEX idx_sheet_sync_config_singleton
  ON public.sheet_sync_config ((true))
  WHERE is_auto_sync IS NOT NULL;   -- covers the only row

-- ─── 2. sheet_sync_log ────────────────────────────────────────────────────────

CREATE TABLE public.sheet_sync_log (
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

CREATE INDEX idx_sheet_sync_log_config_id  ON public.sheet_sync_log (config_id);
CREATE INDEX idx_sheet_sync_log_started_at ON public.sheet_sync_log (started_at DESC);

-- ─── 3. RLS ───────────────────────────────────────────────────────────────────

ALTER TABLE public.sheet_sync_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_sync_log    ENABLE ROW LEVEL SECURITY;

CREATE POLICY sheet_sync_config_admin ON public.sheet_sync_config
  FOR ALL USING (public.is_admin());

CREATE POLICY sheet_sync_log_admin ON public.sheet_sync_log
  FOR ALL USING (public.is_admin());

-- ─── 4. Trigger updated_at on config changes ──────────────────────────────────

CREATE OR REPLACE FUNCTION public._touch_sheet_sync_config()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sheet_sync_config_updated_at
  BEFORE UPDATE ON public.sheet_sync_config
  FOR EACH ROW EXECUTE FUNCTION public._touch_sheet_sync_config();

-- ─── 5. Auto-sync via pg_cron (optional — requires pg_cron extension) ─────────
-- To enable automatic scheduled syncs:
--
--   1. Enable pg_cron in your Supabase project:
--      Dashboard → Database → Extensions → pg_cron
--
--   2. Store your edge function base URL in system_config:
--      INSERT INTO system_config (key, value, description)
--      VALUES ('edge_function_url',
--              'https://<project-ref>.supabase.co/functions/v1',
--              'Supabase Edge Functions base URL');
--
--   3. Schedule the sync job (runs every 30 minutes):
--
-- SELECT cron.schedule(
--   'sheet-sync-auto',
--   '*/30 * * * *',
--   $$
--   SELECT net.http_post(
--     url     := (SELECT value FROM public.system_config WHERE key = 'edge_function_url')
--               || '/sync-google-sheet',
--     headers := jsonb_build_object(
--                  'Content-Type',  'application/json',
--                  'Authorization', 'Bearer ' ||
--                    (SELECT value FROM public.system_config WHERE key = 'service_role_key')
--                ),
--     body    := jsonb_build_object('triggered_by', 'auto')
--   )
--   WHERE EXISTS (
--     SELECT 1 FROM public.sheet_sync_config
--     WHERE is_auto_sync = TRUE
--       AND (last_sync_at IS NULL
--            OR last_sync_at < now() - (auto_sync_interval_minutes || ' minutes')::interval)
--   );
--   $$
-- );
--
-- Note: Store service_role_key in system_config only in private/secured environments.
-- For production, prefer invoking via a server-side cron with the key from env.
-- =============================================================
