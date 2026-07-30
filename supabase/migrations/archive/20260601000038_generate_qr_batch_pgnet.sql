CREATE OR REPLACE FUNCTION public.generate_qr_batch(
  p_size        integer,
  p_admin_id    uuid,
  p_merchant_id uuid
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

  IF p_size < 1 OR p_size > 100000 THEN
    RAISE EXCEPTION 'invalid_batch_size: must be between 1 and 100000';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.merchants WHERE id = p_merchant_id) THEN
    RAISE EXCEPTION 'merchant_not_found: %', p_merchant_id;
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
    size, generated_by, merchant_id,
    start_sequence, end_sequence,
    generation_status
  )
  VALUES (
    p_size, p_admin_id, p_merchant_id,
    v_start_seq, v_end_seq,
    'pending'
  )
  RETURNING id INTO v_batch_id;

  INSERT INTO public.qr_master (code, batch_id)
  SELECT 'DABO-' || lpad(gs::text, 6, '0'), v_batch_id
  FROM generate_series(v_start_seq, v_end_seq) AS gs;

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

  INSERT INTO public.qr_merchant_mapping (qr_code, merchant_id, token_reward, stamp_reward, status)
  SELECT qm.code, p_merchant_id, 1, 1, 'active'
  FROM public.qr_master qm
  WHERE qm.batch_id = v_batch_id
  ON CONFLICT (qr_code) DO NOTHING;

  UPDATE public.qr_batches
  SET generation_status = 'generating', generation_started_at = now()
  WHERE id = v_batch_id;

  -- Read both config values from system_config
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

REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid, uuid) TO authenticated;