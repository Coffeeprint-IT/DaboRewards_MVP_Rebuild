-- =============================================================
-- Migration 040: 8-digit split code format DABO-XXXX-XXXX
--
-- Changes:
--   1. Helper function: to_dabo_serial(n bigint) → 'XXXX-XXXX'
--   2. Update qr_master.code CHECK constraint to allow new format
--   3. Update generate_qr_batch to use new format
--
-- New format: DABO-0000-0001 through DABO-9999-9999
-- Total capacity: 99,999,999 codes
-- Old 6-digit codes (DABO-000001) remain in DB — they are valid
-- existing data and are NOT migrated. New batches use new format.
-- =============================================================

-- ── 1. Serial formatter helper ─────────────────────────────────

CREATE OR REPLACE FUNCTION public.to_dabo_serial(n bigint)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lpad((n / 10000)::text, 4, '0') || '-' || lpad((n % 10000)::text, 4, '0');
$$;

-- Examples:
--   to_dabo_serial(1)        → '0000-0001'  → DABO-0000-0001
--   to_dabo_serial(9999)     → '0000-9999'  → DABO-0000-9999
--   to_dabo_serial(10000)    → '0001-0000'  → DABO-0001-0000
--   to_dabo_serial(99999999) → '9999-9999'  → DABO-9999-9999

-- ── 2. Update CHECK constraint on qr_master.code ───────────────
-- Old: '^DABO-[0-9]+$'  (6-digit, no internal dash)
-- New: accepts both old 6-digit AND new XXXX-XXXX format

ALTER TABLE public.qr_master
  DROP CONSTRAINT IF EXISTS qr_master_code_check;

ALTER TABLE public.qr_master
  ADD CONSTRAINT qr_master_code_check
  CHECK (code ~ '^DABO-([0-9]{6}|[0-9]{4}-[0-9]{4})$');

-- ── 3. Update generate_qr_batch with new serial format ─────────

CREATE OR REPLACE FUNCTION public.generate_qr_batch(
  p_size     integer,
  p_admin_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET statement_timeout = '120s'
SET search_path = public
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

  -- Mark as generating
  UPDATE public.qr_batches
  SET generation_status = 'generating', generation_started_at = now()
  WHERE id = v_batch_id;

  -- Fire Edge Function via pg_net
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
