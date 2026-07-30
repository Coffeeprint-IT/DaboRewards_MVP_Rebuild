-- Migration: 20260606000001_consolidated_fixes
-- Consolidates all post-launch fixes into one clean migration for future deployments.
--
-- Supersedes (already archived):
--   20260605000001 — seed_system_config
--   20260605000002 — seed_storage_buckets
--   20260605000004 — fix_enter_campaign_analytics + broken generate_qr_export
--   20260605000005 — fix_pgnet_positional_args (wrong approach, superseded by 000006)
--   20260605000006 — fix_generate_qr_export_final (correct csv_data approach)
--
-- Excludes:
--   20260605000003 — test_qr_codes (environment-specific, run manually per env)
--
-- All statements are idempotent — safe to run on existing databases.
--
-- ⚠️  After applying to a fresh project, update system_config manually:
--       UPDATE public.system_config SET value = 'https://YOUR-REF.supabase.co/functions/v1'
--         WHERE key = 'edge_function_base_url';
--       UPDATE public.system_config SET value = 'your-service-role-key'
--         WHERE key = 'service_role_key';
--       UPDATE public.system_config SET value = 'https://your-consumer-app.vercel.app'
--         WHERE key = 'qr_base_url';

-- =============================================================================
-- 1. SYSTEM CONFIG SEED
-- =============================================================================

INSERT INTO public.system_config (key, value, description) VALUES
  ('qr_sequence_current',
   '0',
   'Monotonic counter — last allocated QR serial number. NEVER reset in production.'),

  ('edge_function_base_url',
   'https://<project-ref>.supabase.co/functions/v1',
   'Base URL for Edge Functions. Replace <project-ref> after deploy. No trailing slash.'),

  ('service_role_key',
   '',
   'Supabase service role key for pg_net → Edge Function calls. Set after deploy.'),

  ('qr_base_url',
   'https://app.daborewards.com',
   'Base URL encoded in QR codes and sticker images. Update per environment.'),

  ('daily_streak_rewards',
   '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}',
   'JSON map: day_N → tokens awarded on that day of the 7-day streak cycle.'),

  ('pin_max_attempts',
   '5',
   'Failed PIN attempts before lockout'),

  ('pin_lockout_minutes',
   '15',
   'Lockout duration in minutes')

ON CONFLICT (key) DO NOTHING;

-- =============================================================================
-- 2. STORAGE BUCKETS + RLS POLICIES
-- =============================================================================

-- user-avatars: public read, user uploads own avatar
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('user-avatars', 'user-avatars', true, 5242880,
  ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public             = true,
  file_size_limit    = 5242880,
  allowed_mime_types = ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp'];

-- Public media buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('campaigns',      'campaigns',      true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('ads',            'ads',            true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('merchant-media', 'merchant-media', true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('rewards',        'rewards',        true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('prizes',         'prizes',         true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('missions',       'missions',       true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Private buckets (admin only, signed URLs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('qr-exports', 'qr-exports', false, 52428800, ARRAY['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/zip','text/csv']),
  ('qr-images',  'qr-images',  false, 52428800, ARRAY['image/png','image/svg+xml','application/zip'])
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- user-avatars RLS
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='user_avatars_public_read') THEN
    CREATE POLICY "user_avatars_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'user-avatars');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='user_avatars_self_insert') THEN
    CREATE POLICY "user_avatars_self_insert" ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = 'avatars');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='user_avatars_self_update') THEN
    CREATE POLICY "user_avatars_self_update" ON storage.objects FOR UPDATE TO authenticated
      USING (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = 'avatars');
  END IF;
END $$;

-- Public media buckets RLS
DO $$
DECLARE b text;
BEGIN
  FOREACH b IN ARRAY ARRAY['campaigns','ads','merchant-media','rewards','prizes','missions'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='public_read_'||b) THEN
      EXECUTE format('CREATE POLICY "public_read_%s" ON storage.objects FOR SELECT USING (bucket_id = %L)', b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_insert_'||b) THEN
      EXECUTE format('CREATE POLICY "auth_insert_%s" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = %L)', b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_update_'||b) THEN
      EXECUTE format('CREATE POLICY "auth_update_%s" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = %L)', b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_delete_'||b) THEN
      EXECUTE format('CREATE POLICY "auth_delete_%s" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = %L)', b, b);
    END IF;
  END LOOP;
END $$;

-- qr-exports / qr-images RLS (admin only)
DO $$
DECLARE b text;
BEGIN
  FOREACH b IN ARRAY ARRAY['qr-exports','qr-images'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='admin_all_'||b) THEN
      EXECUTE format('CREATE POLICY "admin_all_%s" ON storage.objects FOR ALL TO authenticated USING (bucket_id = %L AND public.is_admin())', b, b);
    END IF;
  END LOOP;
END $$;

-- =============================================================================
-- 3. enter_campaign — ADD ANALYTICS INSERT
-- Fixes missing campaign_entry analytics so entries appear in Notifications / Transactions.
-- =============================================================================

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

  SELECT id, status, end_date, max_tickets_per_user, title
  INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'campaign_not_found'::text, NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.status <> 'active' THEN
    RETURN QUERY SELECT 'campaign_not_active'::text, NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.end_date <= now() THEN
    RETURN QUERY SELECT 'campaign_expired'::text, NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  SELECT COALESCE(SUM(ce.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce
  WHERE ce.campaign_id = p_campaign_id AND ce.user_id = p_user_id;

  IF (v_already_in + p_tickets) > v_campaign.max_tickets_per_user THEN
    RETURN QUERY SELECT 'ticket_cap_exceeded'::text, NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  v_debited := public._debit_wallet(p_user_id, 'tickets', p_tickets);

  IF NOT v_debited THEN
    RETURN QUERY SELECT 'insufficient_tickets'::text, NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  INSERT INTO public.campaign_entries (campaign_id, user_id, tickets_used)
  VALUES (p_campaign_id, p_user_id, p_tickets);

  SELECT w.tickets INTO v_wallet_tickets FROM public.wallet w WHERE w.user_id = p_user_id;

  SELECT COALESCE(SUM(ce2.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce2
  WHERE ce2.campaign_id = p_campaign_id AND ce2.user_id = p_user_id;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'campaign_entry', p_user_id,
    jsonb_build_object(
      'campaign_id',       p_campaign_id,
      'campaign_title',    v_campaign.title,
      'tickets_used',      p_tickets,
      'tickets_remaining', v_wallet_tickets,
      'total_entered',     v_already_in
    )
  );

  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'enter_campaign', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'entered'::text,
                      p_tickets::integer,
                      v_wallet_tickets::integer,
                      v_already_in::integer;
END;
$$;

GRANT  EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) FROM PUBLIC;

-- =============================================================================
-- 4. generate_qr_export — FINAL CORRECT VERSION
-- Uses csv_data column + net.http_post (not net.http_request which doesn't exist
-- in older pg_net versions). Column order: QR URL | PIN | Serial.
-- =============================================================================

-- Ensure csv_data column exists (was added in archive migration 20260604000012)
ALTER TABLE public.qr_batches
  ADD COLUMN IF NOT EXISTS csv_data text;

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
  SET LOCAL work_mem = '256MB';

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

  SELECT start_sequence, end_sequence INTO v_batch
  FROM public.qr_batches WHERE id = p_batch_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'batch not found');
  END IF;

  v_start_fmt := lpad((v_batch.start_sequence / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.start_sequence % 10000)::text, 4, '0');
  v_end_fmt   := lpad((v_batch.end_sequence   / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.end_sequence   % 10000)::text, 4, '0');

  SELECT COUNT(*) INTO v_row_count
  FROM public.qr_master   m
  JOIN public.qr_security s ON s.qr_code = m.code
  WHERE m.batch_id = p_batch_id;

  IF v_row_count = 0 THEN
    UPDATE public.qr_batches SET generation_status = 'failed',
      error_message = 'No QR codes found for batch' WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'empty batch');
  END IF;

  -- Column order: QR URL | PIN | Serial
  SELECT
    'QR URL,PIN,Serial' || chr(13) || chr(10) ||
    string_agg(
      '"' || (v_qr_base_url || '/q/' || m.code) || '",'
      || '"' || s.pin  || '",'
      || '"' || m.code || '"',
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

  -- Store CSV temporarily; Edge Function clears csv_data after successful upload.
  UPDATE public.qr_batches
  SET csv_data          = v_csv,
      generation_status = 'generating',
      error_message     = NULL
  WHERE id = p_batch_id;

  -- Signal Edge Function via net.http_post (JSON payload — tiny, works on all pg_net versions).
  -- The Edge Function reads csv_data, uploads to Storage, marks batch complete.
  PERFORM net.http_post(
    url     := v_edge_base_url || '/generate-qr-images',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || v_service_key
    ),
    body    := jsonb_build_object('batch_id', p_batch_id, 'action', 'upload'),
    timeout_milliseconds := 10000
  );

  RETURN jsonb_build_object(
    'ok',        true,
    'row_count', v_row_count,
    'range',     v_start_fmt || '_to_' || v_end_fmt
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_qr_export(uuid) TO authenticated, service_role;
