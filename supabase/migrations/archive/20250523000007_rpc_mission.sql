-- =============================================================
-- Migration 007: Mission RPCs
--
-- increment_mission_progress  (private — called by claim_qr, spin_wheel,
--   enter_campaign after each qualifying action)
-- complete_mission            (public — marks a specific mission complete
--   and credits the reward; used for discrete missions like referral)
-- =============================================================

-- =============================================================
-- increment_mission_progress  (internal helper)
-- Finds all active missions matching p_action_type, upserts the
-- progress row for p_user_id, and auto-completes + credits reward
-- when progress >= action_count.
--
-- p_period_key  — caller supplies this for context; the function
--   overrides it for daily/weekly missions (computed from now()).
--   Pass NULL for referral/campaign/partner missions.
-- =============================================================
CREATE OR REPLACE FUNCTION public.increment_mission_progress(
  p_user_id     uuid,
  p_action_type text,
  p_period_key  text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mission            RECORD;
  v_progress_row       RECORD;
  v_effective_period   text;
  v_new_progress       integer;
BEGIN
  -- Walk every active mission that matches this action type
  FOR v_mission IN
    SELECT id, type, action_count, reward_type, reward_amount
    FROM public.missions
    WHERE is_active    = TRUE
      AND action_type  = p_action_type
      AND (valid_from  IS NULL OR valid_from  <= now())
      AND (valid_until IS NULL OR valid_until >  now())
  LOOP
    -- Compute the effective period key for this mission's reset cycle
    v_effective_period := CASE v_mission.type
      WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
      ELSE p_period_key   -- NULL for referral / campaign / partner (one-time)
    END;

    -- Upsert progress row — two branches because partial unique indexes
    -- cannot be combined into a single ON CONFLICT clause.
    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES
        (v_mission.id, p_user_id, 1, v_effective_period)
      ON CONFLICT (mission_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress  -- frozen once done
          ELSE mission_progress.progress + 1
        END;
    ELSE
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES
        (v_mission.id, p_user_id, 1, NULL)
      ON CONFLICT (mission_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress
          ELSE mission_progress.progress + 1
        END;
    END IF;

    -- Read back the current progress after upsert
    IF v_effective_period IS NOT NULL THEN
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id
        AND user_id    = p_user_id
        AND period_key = v_effective_period;
    ELSE
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id
        AND user_id    = p_user_id
        AND period_key IS NULL;
    END IF;

    -- Auto-complete and credit reward when threshold reached
    IF NOT v_progress_row.completed
       AND v_progress_row.progress >= v_mission.action_count
    THEN
      -- Mark completed
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id
          AND user_id    = p_user_id
          AND period_key = v_effective_period;
      ELSE
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id
          AND user_id    = p_user_id
          AND period_key IS NULL;
      END IF;

      -- Credit reward
      PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

      -- Log analytics
      INSERT INTO public.analytics (event_type, user_id, metadata)
      VALUES (
        'mission_complete',
        p_user_id,
        jsonb_build_object(
          'mission_id',     v_mission.id,
          'mission_type',   v_mission.type,
          'reward_type',    v_mission.reward_type,
          'reward_amount',  v_mission.reward_amount,
          'period_key',     v_effective_period
        )
      );
    END IF;

  END LOOP;
END;
$$;

-- Private — no public GRANT
REVOKE EXECUTE ON FUNCTION public.increment_mission_progress(uuid, text, text) FROM PUBLIC;


-- =============================================================
-- complete_mission  (public RPC)
-- Directly marks a specific mission as complete and credits the
-- reward. Used for discrete single-event missions (e.g. referral,
-- partner_visit) where the caller determines completion, not the
-- progress counter.
--
-- Returns:
--   result            'completed' | 'already_completed' | 'not_found'
--                     | 'not_active' | 'period_not_applicable'
--   progress          current progress value
--   action_count      required count for this mission
--   reward_credited   whether the reward was issued this call
-- =============================================================
CREATE OR REPLACE FUNCTION public.complete_mission(
  p_user_id    uuid,
  p_mission_id uuid,
  p_period_key text DEFAULT NULL
)
RETURNS TABLE (
  result          text,
  progress        integer,
  action_count    integer,
  reward_credited boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mission      RECORD;
  v_prog         RECORD;
  v_period       text;
BEGIN
  -- Caller must be who they claim
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Load mission
  SELECT id, type, is_active, action_count, reward_type, reward_amount,
         valid_from, valid_until
  INTO v_mission
  FROM public.missions
  WHERE id = p_mission_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, 0, 0, false;
    RETURN;
  END IF;

  IF NOT v_mission.is_active
     OR (v_mission.valid_from  IS NOT NULL AND v_mission.valid_from  > now())
     OR (v_mission.valid_until IS NOT NULL AND v_mission.valid_until <= now())
  THEN
    RETURN QUERY SELECT 'not_active'::text, 0, v_mission.action_count, false;
    RETURN;
  END IF;

  -- Determine effective period key
  v_period := CASE v_mission.type
    WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
    WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
    ELSE p_period_key
  END;

  -- Read existing progress row
  IF v_period IS NOT NULL THEN
    SELECT progress, completed INTO v_prog
    FROM public.mission_progress
    WHERE mission_id = p_mission_id
      AND user_id    = p_user_id
      AND period_key = v_period;
  ELSE
    SELECT progress, completed INTO v_prog
    FROM public.mission_progress
    WHERE mission_id = p_mission_id
      AND user_id    = p_user_id
      AND period_key IS NULL;
  END IF;

  -- Already completed this period
  IF FOUND AND v_prog.completed THEN
    RETURN QUERY SELECT 'already_completed'::text, v_prog.progress, v_mission.action_count, false;
    RETURN;
  END IF;

  -- Upsert progress and mark complete atomically
  IF v_period IS NOT NULL THEN
    INSERT INTO public.mission_progress
      (mission_id, user_id, progress, completed, completed_at, period_key)
    VALUES
      (p_mission_id, p_user_id, v_mission.action_count, TRUE, now(), v_period)
    ON CONFLICT (mission_id, user_id, period_key)
      WHERE period_key IS NOT NULL
    DO UPDATE SET
      progress     = v_mission.action_count,
      completed    = TRUE,
      completed_at = now();
  ELSE
    INSERT INTO public.mission_progress
      (mission_id, user_id, progress, completed, completed_at, period_key)
    VALUES
      (p_mission_id, p_user_id, v_mission.action_count, TRUE, now(), NULL)
    ON CONFLICT (mission_id, user_id)
      WHERE period_key IS NULL
    DO UPDATE SET
      progress     = v_mission.action_count,
      completed    = TRUE,
      completed_at = now();
  END IF;

  -- Credit reward
  PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'mission_complete',
    p_user_id,
    jsonb_build_object(
      'mission_id',    p_mission_id,
      'mission_type',  v_mission.type,
      'reward_type',   v_mission.reward_type,
      'reward_amount', v_mission.reward_amount,
      'period_key',    v_period
    )
  );

  RETURN QUERY SELECT
    'completed'::text,
    v_mission.action_count,
    v_mission.action_count,
    true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_mission(uuid, uuid, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.complete_mission(uuid, uuid, text) TO authenticated;
