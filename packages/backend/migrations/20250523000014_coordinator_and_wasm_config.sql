-- =============================================================
-- Migration 014: Coordinator URL + WASM asset config
--
-- 1. Seeds wasm_asset_url in system_config.
--    Upload the resvg-wasm binary to Supabase Storage before use:
--      a) Download: node -e "require('fs').copyFileSync(
--           require.resolve('@resvg/resvg-wasm/index_bg.wasm'),
--           'resvg-wasm.wasm')"
--      b) Upload to bucket 'assets' as 'resvg-wasm.wasm' (public bucket).
--      c) Set Edge Function env var WASM_ASSET_URL to the public URL.
--         (or update the system_config row below as documentation)
--
-- 2. Replaces generate_qr_batch with a version that calls the
--    coordinator function (/generate-qr-coordinator) instead of
--    /generate-qr-images directly.
--    The coordinator handles batch splitting for >10k code batches.
-- =============================================================


-- -------------------------------------------------------------
-- 1. Seed WASM asset URL in system_config
-- -------------------------------------------------------------
INSERT INTO public.system_config (key, value, description)
VALUES (
  'wasm_asset_url',
  'https://<project-ref>.supabase.co/storage/v1/object/public/assets/resvg-wasm.wasm',
  'Public URL to the resvg-wasm WASM binary stored in Supabase Storage. '
  'Set the WASM_ASSET_URL env var in the Edge Function to this value. '
  'Replace <project-ref> after uploading the .wasm file to the assets bucket.'
)
ON CONFLICT (key) DO NOTHING;


-- -------------------------------------------------------------
-- 2. Replace generate_qr_batch — call coordinator instead of
--    generate-qr-images directly.
--    Full function body (identical to migration 013 except the
--    Edge Function URL path is /generate-qr-coordinator).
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
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF p_size NOT IN (100, 500, 1000, 5000, 10000, 50000, 100000) THEN
    RAISE EXCEPTION 'invalid_batch_size: %', p_size;
  END IF;

  SELECT value::integer INTO v_max_seq
  FROM public.system_config
  WHERE key = 'qr_sequence_current'
  FOR UPDATE;

  v_start_seq := v_max_seq + 1;
  v_end_seq   := v_max_seq + p_size;

  UPDATE public.system_config
  SET value = v_end_seq::text
  WHERE key = 'qr_sequence_current';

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

  INSERT INTO public.qr_master (code, batch_id)
  SELECT
    'DABO-' || lpad(gs::text, 6, '0'),
    v_batch_id
  FROM generate_series(v_start_seq, v_end_seq) AS gs;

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

  UPDATE public.qr_batches
  SET
    generation_status     = 'generating',
    generation_started_at = now()
  WHERE id = v_batch_id;

  -- ── Fire coordinator (handles chunking for large batches) ─────────────────
  SELECT value INTO v_edge_base_url
  FROM public.system_config
  WHERE key = 'edge_function_base_url';

  v_service_key := coalesce(
    nullif(current_setting('app.service_role_key', true), ''),
    ''
  );

  IF v_edge_base_url IS NOT NULL
     AND v_edge_base_url NOT LIKE '%<project-ref>%'
     AND v_service_key <> ''
  THEN
    PERFORM net.http_post(
      url     := v_edge_base_url || '/generate-qr-coordinator',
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

REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) TO authenticated;
