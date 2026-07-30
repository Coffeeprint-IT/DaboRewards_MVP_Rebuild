-- Migration: 20260605000006_fix_generate_qr_export_final
--
-- Fixes generate_qr_export to use the csv_data column approach:
--   1. Build CSV entirely in Postgres
--   2. Store in qr_batches.csv_data (temporary)
--   3. Signal Edge Function via net.http_post (JSON payload — tiny, always works)
--   4. Edge Function reads csv_data, uploads to Storage, clears csv_data, marks complete
--
-- This avoids net.http_request (not available in this pg_net version).
-- Also fixes CSV column order to: QR URL | PIN | Serial

-- ── Ensure csv_data column exists ────────────────────────────────────────────
ALTER TABLE public.qr_batches
  ADD COLUMN IF NOT EXISTS csv_data text;

-- ── generate_qr_export ────────────────────────────────────────────────────────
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

  -- ── 4. Build CSV — column order: QR URL | PIN | Serial ─────────────────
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

  -- ── 5. Store CSV + signal Edge Function via net.http_post ──────────────
  -- CSV is stored temporarily; Edge Function clears it after upload.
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

  RETURN jsonb_build_object(
    'ok',       true,
    'row_count', v_row_count,
    'range',     v_start_fmt || '_to_' || v_end_fmt
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_qr_export(uuid) TO authenticated, service_role;
