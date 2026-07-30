-- =============================================================
-- Migration 008: QR Engine RPCs
--
--   generate_qr_batch      admin — bulk creates QR codes + PINs
--   preview_qr_with_pin    anon+auth — non-destructive PIN validation
--   claim_qr               auth — atomic full claim
--   reset_pin_lock         admin — clears lockout on a QR
--   regenerate_pin         admin — replaces PIN for an unused QR
-- =============================================================


-- =============================================================
-- generate_qr_batch
-- Creates a batch of sequential QR codes with server-generated PINs.
-- Uses system_config.qr_sequence_current (locked) to guarantee
-- non-overlapping code ranges across concurrent calls.
--
-- PIN generation is set-based (bulk INSERT filtered for weak PINs)
-- with a loop for the small fraction that require re-rolls.
--
-- NOTE: Image generation (PNG/SVG/CSV) is handled by the separate
-- generate-qr-images Edge Function triggered after this RPC.
-- That trigger is wired in Phase 2C (Edge Function layer).
--
-- Returns: batch_id uuid
-- =============================================================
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
  v_batch_id   uuid;
  v_max_seq    integer;
  v_start_seq  integer;
  v_end_seq    integer;
BEGIN
  -- Admin-only
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Validate batch size against allowed values
  IF p_size NOT IN (100, 500, 1000, 5000, 10000, 50000, 100000) THEN
    RAISE EXCEPTION 'invalid_batch_size: %', p_size;
  END IF;

  -- Atomically claim a non-overlapping sequence range.
  -- FOR UPDATE serialises concurrent calls on this single config row.
  SELECT value::integer INTO v_max_seq
  FROM public.system_config
  WHERE key = 'qr_sequence_current'
  FOR UPDATE;

  v_start_seq := v_max_seq + 1;
  v_end_seq   := v_max_seq + p_size;

  UPDATE public.system_config
  SET value = v_end_seq::text
  WHERE key = 'qr_sequence_current';

  -- Create the batch record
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

  -- Bulk-insert QR master rows (sequential codes, zero-padded to 6 digits)
  INSERT INTO public.qr_master (code, batch_id)
  SELECT
    'DABO-' || lpad(gs::text, 6, '0'),
    v_batch_id
  FROM generate_series(v_start_seq, v_end_seq) AS gs;

  -- -------------------------------------------------------
  -- PIN generation — set-based bulk insert with weak-PIN
  -- rejection loop.  First pass covers ~99.998% of codes.
  -- Subsequent passes handle the rare weak-PIN collisions.
  -- -------------------------------------------------------
  LOOP
    -- Insert PINs for any codes that don't have one yet,
    -- skipping candidates that fall in the weak-PIN list.
    WITH candidates AS (
      SELECT
        qm.code,
        lpad((floor(random() * 1000000))::bigint::text, 6, '0') AS candidate_pin
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id
        AND qs.id IS NULL          -- not yet assigned
    )
    INSERT INTO public.qr_security (qr_code, pin)
    SELECT code, candidate_pin
    FROM candidates
    WHERE NOT public.is_weak_pin(candidate_pin)
    ON CONFLICT (qr_code) DO NOTHING;

    -- Exit once every code in the batch has a PIN
    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id
        AND qs.id IS NULL
    );
  END LOOP;

  -- Mark batch as generating (Edge Function will set 'complete')
  UPDATE public.qr_batches
  SET
    generation_status     = 'generating',
    generation_started_at = now()
  WHERE id = v_batch_id;

  RETURN v_batch_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) TO authenticated;


-- =============================================================
-- preview_qr_with_pin
-- Non-destructive PIN validation. Returns reward preview on success.
-- Can be called by unauthenticated users (anon) — login happens
-- AFTER the user sees the reward they are about to claim.
--
-- Mutates qr_security on failure (failed_attempt_count, locked_until)
-- but does NOT touch qr_master or wallet.
--
-- Returns one row:
--   result             'valid' | 'invalid_pin' | 'pin_locked'
--                      | 'already_redeemed' | 'not_found'
--   locked_until       set when result = 'pin_locked'
--   attempts_remaining remaining tries before lockout (when result = 'invalid_pin')
--   token_reward       tokens the user will earn on claim
--   stamp_reward       always 1
--   merchant_name      from qr_merchant_mapping (NULL if unmapped)
--   campaign_title     from linked campaign (NULL if none)
-- =============================================================
CREATE OR REPLACE FUNCTION public.preview_qr_with_pin(
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  locked_until       timestamptz,
  attempts_remaining integer,
  token_reward       integer,
  stamp_reward       integer,
  merchant_name      text,
  campaign_title     text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qr            RECORD;
  v_sec           RECORD;
  v_mapping       RECORD;
  v_max_attempts  integer;
  v_lockout_mins  integer;
  v_new_count     integer;
  v_token_reward  integer := 1;
  v_merch_name    text    := NULL;
  v_camp_title    text    := NULL;
BEGIN
  -- Load runtime config
  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Look up QR master record
  SELECT id, is_used INTO v_qr
  FROM public.qr_master
  WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
                        NULL::integer, NULL::integer, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::timestamptz, NULL::integer,
                        NULL::integer, NULL::integer, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- Load security row
  SELECT id, pin, failed_attempt_count, locked_until INTO v_sec
  FROM public.qr_security
  WHERE qr_code = p_qr_code;

  -- Check lockout
  IF v_sec.locked_until IS NOT NULL AND v_sec.locked_until > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, v_sec.locked_until, 0::integer,
                        NULL::integer, NULL::integer, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- Validate PIN
  IF p_pin <> v_sec.pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;

    IF v_new_count >= v_max_attempts THEN
      -- Lock the QR
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now(),
        locked_until         = now() + (v_lockout_mins || ' minutes')::interval
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'pin_locked'::text,
        (now() + (v_lockout_mins || ' minutes')::interval)::timestamptz,
        0::integer,
        NULL::integer, NULL::integer, NULL::text, NULL::text;
    ELSE
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now()
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'invalid_pin'::text,
        NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer,
        NULL::integer, NULL::integer, NULL::text, NULL::text;
    END IF;
    RETURN;
  END IF;

  -- PIN is correct — clear any stale lockout
  IF v_sec.locked_until IS NOT NULL THEN
    UPDATE public.qr_security
    SET locked_until = NULL
    WHERE id = v_sec.id;
  END IF;

  -- Look up merchant mapping for reward preview
  SELECT
    qmm.token_reward,
    m.name        AS merchant_name,
    c.title       AS campaign_title
  INTO v_mapping
  FROM public.qr_merchant_mapping qmm
  LEFT JOIN public.merchants  m ON m.id = qmm.merchant_id
  LEFT JOIN public.campaigns  c ON c.id = qmm.campaign_id
  WHERE qmm.qr_code = p_qr_code
    AND qmm.status  = 'active';

  IF FOUND THEN
    v_token_reward := v_mapping.token_reward;
    v_merch_name   := v_mapping.merchant_name;
    v_camp_title   := v_mapping.campaign_title;
  END IF;

  RETURN QUERY SELECT
    'valid'::text,
    NULL::timestamptz,
    (v_max_attempts - v_sec.failed_attempt_count)::integer,
    v_token_reward::integer,
    1::integer,
    v_merch_name,
    v_camp_title;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) TO anon, authenticated;


-- =============================================================
-- claim_qr
-- Atomic full claim. Re-validates everything (guard against race
-- conditions between preview and claim).
--
-- Lock order to prevent deadlocks:
--   1. qr_master (SELECT FOR UPDATE by code)
--   2. wallet    (via UPDATE — implicit row lock)
--
-- Returns one row:
--   result             'claimed' | 'invalid_pin' | 'pin_locked'
--                      | 'already_redeemed' | 'not_found'
--   tokens_earned      final tokens credited (token_reward × tier_multiplier)
--   stamps_earned      always 1
--   locked_until       set when result = 'pin_locked'
--   attempts_remaining remaining tries (when result = 'invalid_pin')
-- =============================================================
CREATE OR REPLACE FUNCTION public.claim_qr(
  p_user_id uuid,
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  tokens_earned      integer,
  stamps_earned      integer,
  locked_until       timestamptz,
  attempts_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qr              RECORD;
  v_sec             RECORD;
  v_mapping         RECORD;
  v_multiplier      numeric;
  v_base_tokens     integer := 1;
  v_final_tokens    integer;
  v_merchant_id     uuid    := NULL;
  v_location_id     uuid    := NULL;
  v_campaign_id     uuid    := NULL;
  v_max_attempts    integer;
  v_lockout_mins    integer;
  v_new_count       integer;
BEGIN
  -- Caller must be the user they are claiming for
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Lock the QR master row to prevent concurrent claims
  SELECT id, is_used INTO v_qr
  FROM public.qr_master
  WHERE code = p_qr_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Re-check used status under lock (race condition guard)
  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::integer, NULL::integer,
                        NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  -- Load security row
  SELECT id, pin, failed_attempt_count, locked_until INTO v_sec
  FROM public.qr_security
  WHERE qr_code = p_qr_code;

  -- Check lockout
  IF v_sec.locked_until IS NOT NULL AND v_sec.locked_until > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::integer, NULL::integer,
                        v_sec.locked_until, 0::integer;
    RETURN;
  END IF;

  -- Validate PIN
  IF p_pin <> v_sec.pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;

    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now(),
        locked_until         = now() + (v_lockout_mins || ' minutes')::interval
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'pin_locked'::text, NULL::integer, NULL::integer,
        (now() + (v_lockout_mins || ' minutes')::interval)::timestamptz,
        0::integer;
    ELSE
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now()
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'invalid_pin'::text, NULL::integer, NULL::integer,
        NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  -- PIN correct — clear lockout
  UPDATE public.qr_security
  SET locked_until = NULL
  WHERE id = v_sec.id;

  -- Resolve merchant mapping (if any)
  SELECT token_reward, merchant_id, campaign_id
  INTO v_mapping
  FROM public.qr_merchant_mapping
  WHERE qr_code = p_qr_code AND status = 'active';

  IF FOUND THEN
    v_base_tokens  := v_mapping.token_reward;
    v_merchant_id  := v_mapping.merchant_id;
    v_campaign_id  := v_mapping.campaign_id;
  END IF;

  -- Apply tier multiplier (always 1.0 in MVP)
  v_multiplier   := public.get_tier_multiplier(p_user_id);
  v_final_tokens := floor(v_base_tokens * v_multiplier)::integer;

  -- ---- Atomic state changes ----

  -- Mark QR as used
  UPDATE public.qr_master
  SET is_used = TRUE, used_by = p_user_id, used_at = now()
  WHERE id = v_qr.id;

  -- Credit wallet (tokens + 1 stamp)
  UPDATE public.wallet
  SET
    tokens = tokens + v_final_tokens,
    stamps = stamps + 1
  WHERE user_id = p_user_id;

  -- Increment user's lifetime stamp counter
  UPDATE public.users
  SET total_stamps = total_stamps + 1
  WHERE id = p_user_id;

  -- Record claim history
  INSERT INTO public.claim_history (
    user_id, qr_id, merchant_id, location_id, campaign_id,
    tokens_earned, stamps_earned, tier_multiplier
  )
  VALUES (
    p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id,
    v_final_tokens, 1, v_multiplier
  );

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'qr_claim',
    p_user_id,
    jsonb_build_object(
      'qr_code',       p_qr_code,
      'merchant_id',   v_merchant_id,
      'campaign_id',   v_campaign_id,
      'tokens_earned', v_final_tokens,
      'multiplier',    v_multiplier
    )
  );

  -- Advance progress for all active scan_qr missions
  PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);

  RETURN QUERY SELECT
    'claimed'::text,
    v_final_tokens,
    1::integer,
    NULL::timestamptz,
    NULL::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) TO authenticated;


-- =============================================================
-- reset_pin_lock
-- Admin: clears failed_attempt_count, last_attempt_at, locked_until.
-- Does NOT reset the PIN itself.
-- =============================================================
CREATE OR REPLACE FUNCTION public.reset_pin_lock(p_qr_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.qr_master WHERE code = p_qr_code) THEN
    RAISE EXCEPTION 'qr_not_found: %', p_qr_code;
  END IF;

  UPDATE public.qr_security
  SET
    failed_attempt_count = 0,
    last_attempt_at      = NULL,
    locked_until         = NULL
  WHERE qr_code = p_qr_code;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'qr_claim',        -- closest available event type; metadata distinguishes
    auth.uid(),
    jsonb_build_object(
      'admin_action', 'pin_lock_reset',
      'qr_code',      p_qr_code
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reset_pin_lock(text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.reset_pin_lock(text) TO authenticated;


-- =============================================================
-- regenerate_pin
-- Admin: generates a new non-weak PIN for an UNUSED QR code.
-- Simultaneously resets the lock state.
-- Returns the new PIN (shown once — not retrievable after this call).
--
-- Returns:
--   result   'regenerated' | 'already_used' | 'not_found'
--   new_pin  the new 6-digit PIN (NULL on failure)
-- =============================================================
CREATE OR REPLACE FUNCTION public.regenerate_pin(p_qr_code text)
RETURNS TABLE (result text, new_pin text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_used   boolean;
  v_candidate text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  SELECT is_used INTO v_is_used
  FROM public.qr_master
  WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text;
    RETURN;
  END IF;

  IF v_is_used THEN
    RETURN QUERY SELECT 'already_used'::text, NULL::text;
    RETURN;
  END IF;

  -- Generate a new non-weak PIN
  LOOP
    v_candidate := lpad((floor(random() * 1000000))::bigint::text, 6, '0');
    EXIT WHEN NOT public.is_weak_pin(v_candidate);
  END LOOP;

  -- Update security row and reset lock state
  UPDATE public.qr_security
  SET
    pin                  = v_candidate,
    failed_attempt_count = 0,
    last_attempt_at      = NULL,
    locked_until         = NULL
  WHERE qr_code = p_qr_code;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'qr_claim',
    auth.uid(),
    jsonb_build_object(
      'admin_action', 'pin_regenerated',
      'qr_code',      p_qr_code
    )
  );

  RETURN QUERY SELECT 'regenerated'::text, v_candidate;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.regenerate_pin(text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.regenerate_pin(text) TO authenticated;
