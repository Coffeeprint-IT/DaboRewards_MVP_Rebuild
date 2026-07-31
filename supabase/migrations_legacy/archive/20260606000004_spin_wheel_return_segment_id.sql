-- ============================================================================
-- spin_wheel: return the winning segment's unique id
-- ----------------------------------------------------------------------------
-- Root-cause fix for the wheel/reward mismatch: the consumer wheel located the
-- winning slice by `segment_label`, which is NOT unique (duplicate labels land
-- on the wrong slice). The RPC now also returns `segment_id` so the frontend
-- can match the exact winning segment. Adding a column to RETURNS TABLE changes
-- the return type, so we DROP + CREATE.
-- ============================================================================

DROP FUNCTION IF EXISTS public.spin_wheel(uuid);

CREATE OR REPLACE FUNCTION public.spin_wheel(p_user_id uuid)
 RETURNS TABLE(result text, reward_type text, reward_amount integer, segment_label text, segment_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_segment     RECORD;
  v_total_wt    integer := 0;
  v_random      integer;
  v_cumulative  integer := 0;
  v_winner_type text;
  v_winner_amt  integer;
  v_winner_lbl  text;
  v_winner_id   uuid;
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
      NULL::text, NULL::integer, NULL::text, NULL::uuid;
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
      NULL::text, NULL::integer, NULL::text, NULL::uuid;
    RETURN;
  END IF;

  -- Weighted random selection (deterministic iteration order by id)
  v_random := floor(random() * v_total_wt)::integer;

  FOR v_segment IN
    SELECT ss.id AS sid, ss.label, ss.reward_type AS rtype, ss.reward_amount AS ramount, ss.weight
    FROM public.spin_segments ss
    WHERE ss.is_active = TRUE
    ORDER BY ss.id
  LOOP
    v_cumulative := v_cumulative + v_segment.weight;
    IF v_random < v_cumulative THEN
      v_winner_type := v_segment.rtype;
      v_winner_amt  := v_segment.ramount;
      v_winner_lbl  := v_segment.label;
      v_winner_id   := v_segment.sid;
      EXIT;
    END IF;
  END LOOP;

  -- Credit the winning reward
  PERFORM public._credit_wallet(p_user_id, v_winner_type, v_winner_amt);

  -- Record spin history (non-fatal)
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
        'segment',       v_winner_lbl,
        'segment_id',    v_winner_id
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
    v_winner_lbl,
    v_winner_id;
END;
$function$;
