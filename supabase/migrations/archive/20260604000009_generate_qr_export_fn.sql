-- generate_qr_export(p_batch_id)
--
-- Builds the QR batch CSV entirely inside Postgres and uploads it directly
-- to Supabase Storage via net.http_request(). Called as an RPC from the
-- Edge Function — Postgres has no HTTP timeout so this works for any batch size.
--
-- Requires system_config keys:
--   service_role_key      — Supabase service role key (set this after deploy)
--   qr_base_url           — consumer app base URL, e.g. https://app.daborewards.com
--   edge_function_base_url — used to derive the project storage URL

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
  v_storage_base  text;
  v_storage_url   text;
  v_public_url    text;
  v_batch         record;
  v_start_fmt     text;
  v_end_fmt       text;
  v_file_path     text;
  v_csv           text;
  v_request_id    bigint;
  v_response      record;
  v_waited        integer := 0;
BEGIN
  -- Allow large aggregates without spilling to disk on big batches
  SET LOCAL work_mem = '256MB';

  -- ── 1. Load config ────────────────────────────────────────────────────
  SELECT value INTO v_service_key   FROM public.system_config WHERE key = 'service_role_key';
  SELECT value INTO v_qr_base_url   FROM public.system_config WHERE key = 'qr_base_url';
  SELECT value INTO v_edge_base_url FROM public.system_config WHERE key = 'edge_function_base_url';

  IF v_service_key IS NULL OR v_service_key = '' THEN
    UPDATE public.qr_batches
    SET generation_status = 'failed',
        error_message     = 'service_role_key not set in system_config'
    WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'service_role_key not configured');
  END IF;

  -- Derive storage base: https://xxx.supabase.co/storage/v1/object
  v_storage_base := regexp_replace(v_edge_base_url, '/functions/v1.*$', '/storage/v1/object');

  -- ── 2. Batch metadata + filename ──────────────────────────────────────
  SELECT start_sequence, end_sequence INTO v_batch
  FROM public.qr_batches WHERE id = p_batch_id;

  v_start_fmt := lpad((v_batch.start_sequence / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.start_sequence % 10000)::text, 4, '0');
  v_end_fmt   := lpad((v_batch.end_sequence   / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.end_sequence   % 10000)::text, 4, '0');
  v_file_path := 'batches/' || p_batch_id || '/Batch_' || v_start_fmt || '_to_' || v_end_fmt || '.csv';

  v_storage_url := v_storage_base || '/qr-exports/' || v_file_path;
  -- Public URL for download (no auth required — bucket is public)
  v_public_url  := regexp_replace(v_edge_base_url, '/functions/v1.*$', '') ||
                   '/storage/v1/object/public/qr-exports/' || v_file_path;

  -- ── 3. Build CSV entirely in Postgres ─────────────────────────────────
  -- string_agg handles any number of rows; work_mem tuned above.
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
    UPDATE public.qr_batches
    SET generation_status = 'failed',
        error_message     = 'No QR codes found for batch'
    WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'empty batch');
  END IF;

  -- ── 4. Upload to Supabase Storage via pg_net ──────────────────────────
  -- net.http_request() body is bytea — convert text → UTF-8 bytes so the
  -- raw CSV (not JSON-encoded) is sent with Content-Type: text/csv.
  SELECT net.http_request(
    method  := 'POST',
    url     := v_storage_url,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_service_key,
      'Content-Type',  'text/csv',
      'x-upsert',      'true'
    ),
    body    := convert_to(v_csv, 'UTF8'),
    timeout_milliseconds := 300000   -- 5 min upload timeout
  ) INTO v_request_id;

  -- ── 5. Wait for upload to complete (poll net._http_response) ──────────
  -- pg_net is async; we poll up to 120 seconds before giving up.
  LOOP
    PERFORM pg_sleep(2);
    v_waited := v_waited + 2;

    SELECT status_code, timed_out
    INTO   v_response
    FROM   net._http_response
    WHERE  id = v_request_id
    LIMIT  1;

    EXIT WHEN v_response IS NOT NULL;
    EXIT WHEN v_waited >= 120;
  END LOOP;

  IF v_response IS NULL OR v_response.timed_out OR v_response.status_code >= 400 THEN
    UPDATE public.qr_batches
    SET generation_status = 'failed',
        error_message     = 'Storage upload failed (status ' ||
                            COALESCE(v_response.status_code::text, 'timeout') || ')'
    WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'upload failed',
                              'status', v_response.status_code);
  END IF;

  -- ── 6. Mark complete ───────────────────────────────────────────────────
  UPDATE public.qr_batches
  SET generation_status       = 'complete',
      csv_url                 = v_public_url,
      generation_completed_at = now(),
      error_message           = NULL
  WHERE id = p_batch_id;

  RETURN jsonb_build_object('ok', true, 'csv_url', v_public_url);
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_qr_export(uuid)
  TO authenticated, service_role;
