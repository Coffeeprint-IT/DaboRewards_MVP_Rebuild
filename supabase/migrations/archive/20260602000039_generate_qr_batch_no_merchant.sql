-- =============================================================
-- Migration 039: Clean 2-param generate_qr_batch
--
-- Removes merchant binding from batch generation entirely.
-- Batches are now neutral — merchant/reward mapping happens
-- in a separate workflow (Step 3 of production pipeline).
--
-- Drops the 3-param version from migrations 036 + 038.
-- Replaces with clean 2-param: p_size + p_admin_id only.
-- =============================================================

-- Drop the 3-param version
DROP FUNCTION IF EXISTS public.generate_qr_batch(integer, uuid, uuid);

-- Clean 2-param version with pg_net trigger
CREATE OR REPLACE FUNCTION public.generate_qr_batch(
  p_size     integer,
  p_admin_id uuid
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

  IF p_size < 1 OR p_size > 500000 THEN
    RAISE EXCEPTION 'invalid_batch_size: must be between 1 and 500000';
  END IF;

  -- Atomically claim sequence range
  SELECT value::integer INTO v_max_seq
  FROM public.system_config
  WHERE key = 'qr_sequence_current'
  FOR UPDATE;

  v_start_seq := v_max_seq + 1;
  v_end_seq   := v_max_seq + p_size;

  UPDATE public.system_config
  SET value = v_end_seq::text
  WHERE key = 'qr_sequence_current';

  -- Create batch record (no merchant_id — neutral batch)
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

  -- Bulk-insert QR master rows
  INSERT INTO public.qr_master (code, batch_id)
  SELECT
    'DABO-' || lpad(gs::text, 6, '0'),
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

  -- Mark as generating
  UPDATE public.qr_batches
  SET generation_status = 'generating', generation_started_at = now()
  WHERE id = v_batch_id;

  -- Fire Edge Function via pg_net (async, fire-and-forget)
  SELECT value INTO v_edge_base_url FROM public.system_config WHERE key = 'edge_function_base_url';
  SELECT value INTO v_service_key   FROM public.system_config WHERE key = 'service_role_key';

  IF v_edge_base_url IS NOT NULL
     AND v_edge_base_url NOT LIKE '%<project-ref>%'
     AND v_service_key IS NOT NULL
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

REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) TO authenticated;
