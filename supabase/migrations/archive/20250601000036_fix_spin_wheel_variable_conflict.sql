-- =============================================================
-- Migration 036: Fix spin_wheel variable conflict + exception safety
-- Branch: feature/consumer-demo-env
-- Ported from: origin/testing migrations 034 + 035
-- =============================================================
-- Root cause:
--   spin_wheel RETURNS TABLE declares reward_type, reward_amount, segment_label
--   as OUT variables.  The FOR loop body does:
--     SELECT label, reward_type, reward_amount, weight FROM public.spin_segments
--   Without #variable_conflict use_column, PostgreSQL default (use_variable)
--   resolves reward_type/reward_amount to the OUT variables (NULL), NOT the
--   spin_segments table columns.  The spin_history INSERT then receives NULL
--   for reward_type and reward_amount, violating NOT NULL constraints and
--   causing the entire RPC to throw — surfacing as "Spin failed" on the client.
--
--   Additionally the spin_history INSERT was NOT wrapped in an exception handler,
--   meaning any FK or constraint violation killed the whole spin.
--
-- Fix:
--   1. Add #variable_conflict use_column pragma
--   2. Wrap spin_history INSERT in BEGIN…EXCEPTION (non-fatal)
--   3. Wrap analytics INSERT in BEGIN…EXCEPTION (non-fatal)
-- =============================================================

CREATE OR REPLACE FUNCTION public.spin_wheel(p_user_id uuid)
RETURNS TABLE (
  result        text,
  reward_type   text,
  reward_amount integer,
  segment_label text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_segment     RECORD;
  v_total_wt    integer := 0;
  v_random      integer;
  v_cumulative  integer := 0;
  v_winner_type text;
  v_winner_amt  integer;
  v_winner_lbl  text;
  v_debited     boolean;
BEGIN
  -- Caller must be who they claim
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Debit 1 token (acquires wallet row lock internally)
  v_debited := public._debit_wallet(p_user_id, 'tokens', 1);

  IF NOT v_debited THEN
    RETURN QUERY SELECT
      'insufficient_tokens'::text,
      NULL::text, NULL::integer, NULL::text;
    RETURN;
  END IF;

  -- Compute total weight of active segments
  SELECT COALESCE(SUM(w.weight), 0) INTO v_total_wt
  FROM public.spin_segments w
  WHERE w.is_active = TRUE;

  IF v_total_wt = 0 THEN
    -- No active segments — refund the token and return a proper result row
    PERFORM public._credit_wallet(p_user_id, 'tokens', 1);
    RETURN QUERY SELECT
      'no_active_spin_segments'::text,
      NULL::text, NULL::integer, NULL::text;
    RETURN;
  END IF;

  -- Weighted random selection
  v_random := floor(random() * v_total_wt)::integer;

  FOR v_segment IN
    SELECT ss.label, ss.reward_type AS rtype, ss.reward_amount AS ramount, ss.weight
    FROM public.spin_segments ss
    WHERE ss.is_active = TRUE
    ORDER BY ss.id
  LOOP
    v_cumulative := v_cumulative + v_segment.weight;
    IF v_random < v_cumulative THEN
      v_winner_type := v_segment.rtype;
      v_winner_amt  := v_segment.ramount;
      v_winner_lbl  := v_segment.label;
      EXIT;
    END IF;
  END LOOP;

  -- Credit the winning reward
  PERFORM public._credit_wallet(p_user_id, v_winner_type, v_winner_amt);

  -- Record spin history (non-fatal — FK or constraint failure must not block the reward)
  BEGIN
    INSERT INTO public.spin_history (user_id, tokens_spent, reward_type, reward_amount)
    VALUES (p_user_id, 1, v_winner_type, v_winner_amt);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Log analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'spin',
      p_user_id,
      jsonb_build_object(
        'reward_type',   v_winner_type,
        'reward_amount', v_winner_amt,
        'segment',       v_winner_lbl
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

  -- Advance progress for active spin_wheel missions (non-fatal)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'spin_wheel', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT
    'spun'::text,
    v_winner_type,
    v_winner_amt,
    v_winner_lbl;
END;
$$;
