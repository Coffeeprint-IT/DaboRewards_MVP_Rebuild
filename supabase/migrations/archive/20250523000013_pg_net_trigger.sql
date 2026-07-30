-- =============================================================
-- Migration 013: pg_net trigger — generate_qr_batch → generate-qr-images
--
-- Wires generate_qr_batch() to invoke the generate-qr-images Supabase
-- Edge Function asynchronously via net.http_post() (pg_net extension).
--
-- One-time setup required before deploying:
--   1. Deploy the Edge Function:
--        supabase functions deploy generate-qr-images --no-verify-jwt
--
--   2. Set the service role key as a DB parameter (Supabase SQL editor):
--        ALTER DATABASE postgres SET "app.service_role_key" = '<service_role_key>';
--      The key is found in Supabase Dashboard → Settings → API.
--      This parameter is readable inside SECURITY DEFINER functions via
--      current_setting('app.service_role_key', true) and is never
--      exposed to unprivileged roles or the public API.
--
--   3. Update the seeded edge_function_base_url below (or via SQL):
--        UPDATE public.system_config
--        SET value = 'https://<project-ref>.supabase.co/functions/v1'
--        WHERE key = 'edge_function_base_url';
--
-- Behaviour when not configured:
--   If edge_function_base_url is the placeholder value, or
--   app.service_role_key is empty/unset, the pg_net call is skipped and
--   generate_qr_batch returns the batch_id immediately with status
--   'generating'.  Images can be triggered manually by calling the Edge
--   Function directly until the parameter is configured.
-- =============================================================


-- -------------------------------------------------------------
-- 1. Enable pg_net extension
--    On Supabase hosted this extension is pre-installed; this is a no-op.
--    On self-hosted Postgres you may need: apt-get install postgresql-pg-net
-- -------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;


-- -------------------------------------------------------------
-- 2. Seed Edge Function base URL in system_config
--    Replace the placeholder value after project creation.
-- -------------------------------------------------------------
INSERT INTO public.system_config (key, value, description)
VALUES (
  'edge_function_base_url',
  'https://<project-ref>.supabase.co/functions/v1',
  'Base URL for Supabase Edge Functions. No trailing slash. Replace <project-ref> before use.'
)
ON CONFLICT (key) DO NOTHING;


-- -------------------------------------------------------------
-- 3. Replace generate_qr_batch with pg_net-enabled version
--
-- This is a full CREATE OR REPLACE — identical to migration 008
-- except for the pg_net call appended after status = 'generating'.
-- Keeping the full body here makes the migration self-documenting
-- and avoids a fragile ALTER-then-patch approach.
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_qr_batch(
  p_size      integer,
  p_admin_id  uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch_id      uuid;
  v_max_seq       integer;
  v_start_seq     integer;
  v_end_seq       integer;
  v_edge_base_url text;
  v_service_key   text;
BEGIN
  -- Admin-only
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Validate batch size against allowed values
  IF p_size NOT IN (100, 500, 1000, 5000, 10000, 50000, 100000) THEN
    RAISE EXCEPTION 'invalid_batch_size: %', p_size;
  END IF;

  -- ── Claim a non-overlapping sequence range ───────────────────
  -- FOR UPDATE serialises concurrent calls on this config row.
  SELECT value::integer INTO v_max_seq
  FROM public.system_config
  WHERE key = 'qr_sequence_current'
  FOR UPDATE;

  v_start_seq := v_max_seq + 1;
  v_end_seq   := v_max_seq + p_size;

  UPDATE public.system_config
  SET value = v_end_seq::text
  WHERE key = 'qr_sequence_current';

  -- ── Create batch record ───────────────────────────────────────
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

  -- ── Bulk-insert QR master rows ────────────────────────────────
  INSERT INTO public.qr_master (code, batch_id)
  SELECT
    'DABO-' || lpad(gs::text, 6, '0'),
    v_batch_id
  FROM generate_series(v_start_seq, v_end_seq) AS gs;

  -- ── PIN generation ────────────────────────────────────────────
  -- Set-based bulk INSERT filtered for weak PINs.
  -- First pass covers ~99.998% of codes; the loop handles rare
  -- weak-PIN re-rolls.
  LOOP
    WITH candidates AS (
      SELECT
        qm.code,
        lpad((floor(random() * 1000000))::bigint::text, 6, '0') AS candidate_pin
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id
        AND qs.id IS NULL
    )
    INSERT INTO public.qr_security (qr_code, pin)
    SELECT code, candidate_pin
    FROM candidates
    WHERE NOT public.is_weak_pin(candidate_pin)
    ON CONFLICT (qr_code) DO NOTHING;

    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id
        AND qs.id IS NULL
    );
  END LOOP;

  -- ── Mark as generating ────────────────────────────────────────
  UPDATE public.qr_batches
  SET
    generation_status     = 'generating',
    generation_started_at = now()
  WHERE id = v_batch_id;

  -- ── Fire Edge Function via pg_net (async, fire-and-forget) ────
  -- Reads the Edge Function URL from system_config and the service
  -- role key from a DB-level parameter set via ALTER DATABASE.
  -- Skipped gracefully if either is not yet configured, so the RPC
  -- works in development before the Edge Function is deployed.
  SELECT value INTO v_edge_base_url
  FROM public.system_config
  WHERE key = 'edge_function_base_url';

  -- current_setting returns '' (not NULL) when missing and raise_error=false
  v_service_key := coalesce(
    nullif(current_setting('app.service_role_key', true), ''),
    ''
  );

  IF v_edge_base_url IS NOT NULL
     AND v_edge_base_url NOT LIKE '%<project-ref>%'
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

-- Restore grants (CREATE OR REPLACE resets them)
REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) TO authenticated;
