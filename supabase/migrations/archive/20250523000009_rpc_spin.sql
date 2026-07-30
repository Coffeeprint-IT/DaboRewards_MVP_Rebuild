-- =============================================================
-- Migration 009: spin_wheel RPC
-- Cost: 1 token per spin.
-- Reward: weighted random selection from active spin_segments.
-- Client animation is cosmetic — server result is authoritative.
-- =============================================================

CREATE OR REPLACE FUNCTION public.spin_wheel(p_user_id uuid)
RETURNS TABLE (
  result        text,     -- 'spun' | 'insufficient_tokens'
  reward_type   text,
  reward_amount integer,
  segment_label text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  SELECT COALESCE(SUM(weight), 0) INTO v_total_wt
  FROM public.spin_segments
  WHERE is_active = TRUE;

  IF v_total_wt = 0 THEN
    -- No active segments — refund the token and abort
    PERFORM public._credit_wallet(p_user_id, 'tokens', 1);
    RAISE EXCEPTION 'no_active_spin_segments';
  END IF;

  -- Weighted random selection:
  -- Pick a random integer in [0, total_weight).
  -- Walk segments in a deterministic order; first segment whose
  -- cumulative weight exceeds the random value is the winner.
  v_random := floor(random() * v_total_wt)::integer;

  FOR v_segment IN
    SELECT label, reward_type, reward_amount, weight
    FROM public.spin_segments
    WHERE is_active = TRUE
    ORDER BY id     -- stable ordering required for reproducibility
  LOOP
    v_cumulative := v_cumulative + v_segment.weight;

    IF v_random < v_cumulative THEN
      v_winner_type := v_segment.reward_type;
      v_winner_amt  := v_segment.reward_amount;
      v_winner_lbl  := v_segment.label;
      EXIT;
    END IF;
  END LOOP;

  -- Credit the winning reward
  PERFORM public._credit_wallet(p_user_id, v_winner_type, v_winner_amt);

  -- Record spin history
  INSERT INTO public.spin_history (user_id, tokens_spent, reward_type, reward_amount)
  VALUES (p_user_id, 1, v_winner_type, v_winner_amt);

  -- Log analytics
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

  -- Advance progress for all active spin_wheel missions
  PERFORM public.increment_mission_progress(p_user_id, 'spin_wheel', NULL);

  RETURN QUERY SELECT
    'spun'::text,
    v_winner_type,
    v_winner_amt,
    v_winner_lbl;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.spin_wheel(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.spin_wheel(uuid) TO authenticated;
