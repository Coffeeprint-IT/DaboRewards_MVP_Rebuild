-- =============================================================================
-- Fix: generate_qr_batch silently skips triggering the export when
-- edge_function_base_url / service_role_key are missing or placeholder --
-- exactly what happened after the system_config reset in this project.
--
-- Root cause: the function unconditionally set generation_status = 'generating'
-- BEFORE checking whether it could actually fire net.http_post to kick off the
-- export. When the config check failed, the PERFORM was skipped with no error
-- and no status change -- the batch (and its qr_master/qr_security rows,
-- which ARE valid and usable) was left stuck showing "Generating" forever,
-- with the admin dashboard polling a status that would never change.
--
-- generate_qr_export already had this right (validates config first, marks
-- 'failed' with a message if missing) -- this migration brings
-- generate_qr_batch's trigger step in line with that same pattern. No other
-- net.http_post call site in the schema has this gap (grepped and confirmed).
--
-- Behavior change: if edge_function_base_url / service_role_key are missing
-- when a batch is created, the batch is still created (codes + PINs exist and
-- are valid), but generation_status is immediately set to 'failed' with a
-- clear error_message instead of a fake 'generating'. Once config is fixed,
-- call `SELECT public.generate_qr_export('<batch_id>');` directly to retry --
-- no need to regenerate the batch or its codes.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "statement_timeout" TO '120s'
    SET "search_path" TO 'public'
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

  -- Resolve export config BEFORE deciding the batch's status. A missing or
  -- placeholder config must produce a visible 'failed' state, not a silent
  -- no-op left disguised as 'generating'.
  SELECT value INTO v_edge_base_url FROM public.system_config WHERE key = 'edge_function_base_url';
  SELECT value INTO v_service_key   FROM public.system_config WHERE key = 'service_role_key';

  IF v_edge_base_url IS NULL
     OR v_edge_base_url LIKE '%<project-ref>%'
     OR v_service_key IS NULL
     OR v_service_key = ''
  THEN
    UPDATE public.qr_batches
    SET generation_status = 'failed',
        error_message     = 'Codes and PINs were generated, but export was not triggered: '
                          || 'edge_function_base_url / service_role_key not configured in system_config. '
                          || 'Fix system_config, then call generate_qr_export(''' || v_batch_id || ''') to retry.'
    WHERE id = v_batch_id;
    RETURN v_batch_id;
  END IF;

  -- Mark as generating only once we know the trigger will actually fire.
  UPDATE public.qr_batches
  SET generation_status = 'generating', generation_started_at = now()
  WHERE id = v_batch_id;

  PERFORM net.http_post(
    url     := v_edge_base_url || '/generate-qr-images',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || v_service_key
    ),
    body    := jsonb_build_object('batch_id', v_batch_id),
    timeout_milliseconds := 5000
  );

  RETURN v_batch_id;
END;
$$;

ALTER FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_qr_batch"("p_size" integer, "p_admin_id" "uuid") TO "service_role";