-- Migration: 20260605000004_fix_enter_campaign_analytics
-- Adds analytics INSERT to enter_campaign RPC so campaign entries appear in NRT.
-- Also fixes CSV export column order: QR URL | PIN | Serial.

-- ── 1. enter_campaign — add analytics event ───────────────────────────────────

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

  SELECT w.tickets INTO v_wallet_tickets
  FROM public.wallet w WHERE w.user_id = p_user_id;

  SELECT COALESCE(SUM(ce2.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce2
  WHERE ce2.campaign_id = p_campaign_id AND ce2.user_id = p_user_id;

  -- ── Analytics INSERT (was missing) ─────────────────────────────────────────
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'campaign_entry',
    p_user_id,
    jsonb_build_object(
      'campaign_id',        p_campaign_id,
      'campaign_title',     v_campaign.title,
      'tickets_used',       p_tickets,
      'tickets_remaining',  v_wallet_tickets,
      'total_entered',      v_already_in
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

GRANT EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) FROM PUBLIC;

-- ── 2. generate_qr_export — fix CSV column order to QR URL | PIN | Serial ─────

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
  SET LOCAL work_mem = '256MB';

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

  v_storage_base := regexp_replace(v_edge_base_url, '/functions/v1.*$', '/storage/v1/object');

  SELECT start_sequence, end_sequence INTO v_batch
  FROM public.qr_batches WHERE id = p_batch_id;

  v_start_fmt := lpad((v_batch.start_sequence / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.start_sequence % 10000)::text, 4, '0');
  v_end_fmt   := lpad((v_batch.end_sequence   / 10000)::text, 4, '0') || '-' ||
                 lpad((v_batch.end_sequence   % 10000)::text, 4, '0');
  v_file_path := 'batches/' || p_batch_id || '/Batch_' || v_start_fmt || '_to_' || v_end_fmt || '.csv';

  v_storage_url := v_storage_base || '/qr-exports/' || v_file_path;
  v_public_url  := regexp_replace(v_edge_base_url, '/functions/v1.*$', '') ||
                   '/storage/v1/object/public/qr-exports/' || v_file_path;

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
    UPDATE public.qr_batches
    SET generation_status = 'failed',
        error_message     = 'No QR codes found for batch'
    WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'empty batch');
  END IF;

  SELECT net.http_request(
    method  := 'POST',
    url     := v_storage_url,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_service_key,
      'Content-Type',  'text/csv',
      'x-upsert',      'true'
    ),
    body    := convert_to(v_csv, 'UTF8'),
    timeout_milliseconds := 300000
  ) INTO v_request_id;

  LOOP
    PERFORM pg_sleep(2);
    v_waited := v_waited + 2;
    SELECT status_code, timed_out INTO v_response
    FROM net._http_response WHERE id = v_request_id LIMIT 1;
    EXIT WHEN v_response IS NOT NULL;
    EXIT WHEN v_waited >= 120;
  END LOOP;

  IF v_response IS NULL OR v_response.timed_out OR v_response.status_code >= 400 THEN
    UPDATE public.qr_batches
    SET generation_status = 'failed',
        error_message     = 'Storage upload failed (status ' ||
                            COALESCE(v_response.status_code::text, 'timeout') || ')'
    WHERE id = p_batch_id;
    RETURN jsonb_build_object('error', 'upload failed', 'status', v_response.status_code);
  END IF;

  UPDATE public.qr_batches
  SET generation_status       = 'complete',
      csv_url                 = v_public_url,
      generation_completed_at = now(),
      error_message           = NULL
  WHERE id = p_batch_id;

  RETURN jsonb_build_object('ok', true, 'csv_url', v_public_url);
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_qr_export(uuid) TO authenticated, service_role;
