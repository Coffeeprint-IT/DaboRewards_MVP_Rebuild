-- =============================================================================
-- Fix: generate_qr_export gets stuck on generation_status = 'generating' forever
-- for large batches (observed with a 500k-row test batch).
--
-- Root cause: the CSV is built with a single string_agg() query joining
-- qr_master + qr_security across the whole batch. For 500k rows this exceeds
-- the statement_timeout inherited from the calling role, so Postgres cancels
-- the statement (57014 query_canceled). Because the function had no exception
-- handler, the whole transaction aborted -- including the UPDATE that would
-- have set generation_status = 'failed' with an error_message. The batch row
-- is left however it was before the call (typically 'generating', set by the
-- admin UI optimistically before invoking this RPC), so the dashboard polls
-- forever waiting for a status that will never change.
--
-- Fix:
--   1. Raise statement_timeout for this function's transaction so large
--      batches have room to complete (mirrors the existing SET LOCAL work_mem
--      pattern already used here).
--   2. Wrap the whole body in EXCEPTION WHEN OTHERS so ANY failure -- timeout
--      or otherwise -- always writes generation_status = 'failed' with
--      SQLERRM, so the UI stops polling and shows the real error instead of
--      hanging indefinitely.
-- =============================================================================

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
  SET LOCAL statement_timeout = '300s';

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

  -- Signal Edge Function via net.http_post (JSON payload -- tiny, works on all pg_net versions).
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

EXCEPTION WHEN OTHERS THEN
  -- Any failure (including a cancelled statement from a timeout) must still
  -- leave the batch in a terminal, visible state instead of stuck forever
  -- on 'generating'.
  UPDATE public.qr_batches
  SET generation_status = 'failed',
      error_message     = 'generate_qr_export failed: ' || SQLERRM
  WHERE id = p_batch_id;
  RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_qr_export(uuid) TO authenticated, service_role;

-- Unstick the batch that got stranded on 'generating' before this fix existed.
UPDATE public.qr_batches
SET generation_status = 'failed',
    error_message     = 'Export timed out on original run (500k-row batch exceeded statement_timeout); retry after this fix.'
WHERE generation_status = 'generating'
  AND csv_url IS NULL;