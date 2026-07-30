-- =============================================================
-- Migration 015: Phase 4 runtime fixes
--
-- 1. Analytics consumer SELECT policy (notification feed works for users)
-- 2. Batch size constraint — add 2500, keep 100000, drop 50000
-- 3. generate_qr_batch RPC — same batch-size fix
-- 4. missions.type CHECK — add 'one_time' for admin CRUD
-- 5. _credit_wallet — handle 'stamps' reward type
-- =============================================================


-- =============================================================
-- 1. Analytics: allow authenticated users to read their own events
--    (getUserNotifications service reads analytics as the user feed)
-- =============================================================
CREATE POLICY analytics_consumer_select ON public.analytics
  FOR SELECT
  USING (user_id = auth.uid());


-- =============================================================
-- 2. qr_batches: extend size CHECK to include 2500
--    (drop old constraint, add updated one)
-- =============================================================
ALTER TABLE public.qr_batches
  DROP CONSTRAINT IF EXISTS qr_batches_size_check;

ALTER TABLE public.qr_batches
  ADD CONSTRAINT qr_batches_size_check
  CHECK (size IN (100, 500, 1000, 2500, 5000, 10000, 100000));


-- =============================================================
-- 3. generate_qr_batch RPC — add 2500 to the allowed-size guard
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
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF p_size NOT IN (100, 500, 1000, 2500, 5000, 10000, 100000) THEN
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
    size, generated_by, start_sequence, end_sequence, generation_status
  )
  VALUES (p_size, p_admin_id, v_start_seq, v_end_seq, 'pending')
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
    SELECT code, candidate_pin
    FROM candidates
    WHERE NOT public.is_weak_pin(candidate_pin)
    ON CONFLICT (qr_code) DO NOTHING;

    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id AND qs.id IS NULL
    );
  END LOOP;

  UPDATE public.qr_batches
  SET generation_status = 'generating', generation_started_at = now()
  WHERE id = v_batch_id;

  RETURN v_batch_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) TO authenticated;


-- =============================================================
-- 4. missions.type — add 'one_time' for admin UI
--    (drop old constraint, add extended one)
-- =============================================================
ALTER TABLE public.missions
  DROP CONSTRAINT IF EXISTS missions_type_check;

ALTER TABLE public.missions
  ADD CONSTRAINT missions_type_check
  CHECK (type IN ('daily', 'weekly', 'referral', 'campaign', 'partner', 'one_time'));


-- =============================================================
-- 5. _credit_wallet — handle 'stamps' reward type
--    (missions may reward stamps in future configurations)
-- =============================================================
CREATE OR REPLACE FUNCTION public._credit_wallet(
  p_user_id     uuid,
  p_reward_type text,
  p_amount      integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.wallet
  SET
    points  = points  + CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  + CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets + CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END,
    stamps  = stamps  + CASE WHEN p_reward_type = 'stamps'  THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._credit_wallet(uuid, text, integer) FROM PUBLIC;
