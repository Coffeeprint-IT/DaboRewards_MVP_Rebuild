-- =============================================================
-- Migration: backfill_mission_progress + fix analytics constraint
--
-- Problem: when admin creates a mission AFTER the user has already
-- performed the required actions today/this week, the mission sits
-- at 0 progress until the user does another action. This RPC replays
-- past analytics events against newly-created missions (both
-- single-condition and composite) that have no progress row yet.
--
-- Also fixes: analytics CHECK constraint was missing 'partner_visit',
-- causing record_partner_visit (migration 006) to fail silently.
-- =============================================================


-- ── 1. Add 'partner_visit' to the analytics event_type constraint ────────────
ALTER TABLE public.analytics
  DROP CONSTRAINT IF EXISTS analytics_event_type_check;

ALTER TABLE public.analytics
  ADD CONSTRAINT analytics_event_type_check CHECK (
    event_type = ANY (ARRAY[
      'qr_claim'::text,
      'spin'::text,
      'mission_complete'::text,
      'campaign_entry'::text,
      'referral'::text,
      'login'::text,
      'reward_redemption'::text,
      'daily_claim'::text,
      'partner_visit'::text
    ])
  );


-- ── 2. backfill_mission_progress(p_user_id) ──────────────────────────────────
--
-- Handles BOTH single-condition (legacy) and composite missions.
--
-- For single-condition missions: checks mission_progress, counts analytics,
-- calls increment_mission_progress N times.
--
-- For composite missions: checks mission_condition_progress per condition,
-- counts analytics per condition, calls increment_mission_progress N times.
-- After all conditions are processed, checks full-mission completion and
-- credits the reward if all conditions are satisfied.
--
-- Fully idempotent: any mission/condition that already has a progress row
-- for the current period is skipped immediately.
--
-- Event-source mapping:
--   scan_qr        → analytics 'qr_claim'
--   spin_wheel     → analytics 'spin'
--   enter_campaign → campaign_entries table
--   refer_user     → analytics 'referral' where metadata->>'role' = 'referrer'
--   partner_visit  → analytics 'partner_visit'
--
CREATE OR REPLACE FUNCTION public.backfill_mission_progress(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mission       RECORD;
  v_condition     RECORD;
  v_cond_check    RECORD;
  v_event_count   bigint;
  v_capped        bigint;
  v_all_complete  boolean;
  v_daily_key     text        := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');
  v_weekly_key    text        := to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW');
  v_week_start    timestamptz := date_trunc('isowk', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_day_start     timestamptz := (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T00:00:00Z')::timestamptz;
  v_period_key    text;
  i               bigint;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- ================================================================
  -- PART 1 — Single-condition (legacy) missions
  -- ================================================================
  FOR v_mission IN
    SELECT m.id, m.type, m.action_type, m.action_count,
           m.reward_type, m.reward_amount, m.is_repeatable
    FROM   public.missions m
    WHERE  m.is_active = TRUE
      AND  (m.valid_from  IS NULL OR m.valid_from  <= now())
      AND  (m.valid_until IS NULL OR m.valid_until >  now())
      AND  NOT EXISTS (
             SELECT 1 FROM public.mission_conditions mc WHERE mc.mission_id = m.id
           )
  LOOP
    v_period_key := CASE v_mission.type
      WHEN 'daily'  THEN v_daily_key
      WHEN 'weekly' THEN v_weekly_key
      ELSE NULL
    END;

    -- Skip if already has a progress row for this period
    IF v_period_key IS NOT NULL THEN
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key = v_period_key
      );
    ELSE
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key IS NULL
      );
    END IF;

    v_event_count := _backfill_count_events(
      p_user_id, v_mission.action_type, v_mission.type,
      v_day_start, v_week_start
    );

    FOR i IN 1 .. LEAST(v_event_count, v_mission.action_count) LOOP
      BEGIN
        PERFORM public.increment_mission_progress(p_user_id, v_mission.action_type, NULL);
      EXCEPTION WHEN OTHERS THEN NULL; END;
    END LOOP;
  END LOOP;


  -- ================================================================
  -- PART 2 — Composite multi-condition missions
  -- ================================================================

  -- Step A: backfill each condition that has no progress row yet
  FOR v_condition IN
    SELECT mc.id          AS condition_id,
           mc.mission_id,
           mc.action_type,
           mc.action_count,
           m.type         AS mission_type
    FROM   public.mission_conditions mc
    JOIN   public.missions m ON m.id = mc.mission_id
    WHERE  m.is_active = TRUE
      AND  (m.valid_from  IS NULL OR m.valid_from  <= now())
      AND  (m.valid_until IS NULL OR m.valid_until >  now())
  LOOP
    v_period_key := CASE v_condition.mission_type
      WHEN 'daily'  THEN v_daily_key
      WHEN 'weekly' THEN v_weekly_key
      ELSE NULL
    END;

    IF v_period_key IS NOT NULL THEN
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.mission_condition_progress
        WHERE condition_id = v_condition.condition_id AND user_id = p_user_id
          AND period_key = v_period_key
      );
    ELSE
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.mission_condition_progress
        WHERE condition_id = v_condition.condition_id AND user_id = p_user_id
          AND period_key IS NULL
      );
    END IF;

    v_event_count := _backfill_count_events(
      p_user_id, v_condition.action_type, v_condition.mission_type,
      v_day_start, v_week_start
    );

    IF v_event_count = 0 THEN CONTINUE; END IF;

    v_capped := LEAST(v_event_count, v_condition.action_count);

    -- Insert condition progress directly (avoids re-triggering Part 1 logic
    -- for single-condition missions via increment_mission_progress).
    -- Use explicit SELECT → INSERT (not ON CONFLICT) because the unique
    -- indexes are partial-predicate indexes that Supabase cannot resolve
    -- at runtime — same root cause as the original Part 1 bug.
    IF v_period_key IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.mission_condition_progress
        WHERE condition_id = v_condition.condition_id AND user_id = p_user_id
          AND period_key = v_period_key
      ) THEN
        INSERT INTO public.mission_condition_progress
          (mission_id, condition_id, user_id, progress, completed, period_key)
        VALUES (v_condition.mission_id, v_condition.condition_id, p_user_id,
                v_capped::int, v_capped >= v_condition.action_count, v_period_key);
      END IF;
    ELSE
      IF NOT EXISTS (
        SELECT 1 FROM public.mission_condition_progress
        WHERE condition_id = v_condition.condition_id AND user_id = p_user_id
          AND period_key IS NULL
      ) THEN
        INSERT INTO public.mission_condition_progress
          (mission_id, condition_id, user_id, progress, completed, period_key)
        VALUES (v_condition.mission_id, v_condition.condition_id, p_user_id,
                v_capped::int, v_capped >= v_condition.action_count, NULL);
      END IF;
    END IF;
  END LOOP;

  -- Step B: for each composite mission, check if all conditions are now
  -- complete and credit the reward if so (and not already credited)
  FOR v_mission IN
    SELECT DISTINCT m.id, m.type, m.reward_type, m.reward_amount,
                    m.is_repeatable, m.campaign_id
    FROM   public.mission_conditions mc
    JOIN   public.missions m ON m.id = mc.mission_id
    WHERE  m.is_active = TRUE
      AND  (m.valid_from  IS NULL OR m.valid_from  <= now())
      AND  (m.valid_until IS NULL OR m.valid_until >  now())
  LOOP
    v_period_key := CASE v_mission.type
      WHEN 'daily'  THEN v_daily_key
      WHEN 'weekly' THEN v_weekly_key
      ELSE NULL
    END;

    -- Skip if reward already credited for this period
    IF v_period_key IS NOT NULL THEN
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key = v_period_key AND completed = TRUE
      );
    ELSE
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key IS NULL AND completed = TRUE
      );
    END IF;

    -- Check all conditions are complete for this period
    v_all_complete := TRUE;
    FOR v_cond_check IN
      SELECT mc2.id AS cid FROM public.mission_conditions mc2
      WHERE mc2.mission_id = v_mission.id
    LOOP
      IF v_period_key IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress
          WHERE condition_id = v_cond_check.cid AND user_id = p_user_id
            AND period_key = v_period_key AND completed = TRUE
        ) THEN v_all_complete := FALSE; EXIT; END IF;
      ELSE
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress
          WHERE condition_id = v_cond_check.cid AND user_id = p_user_id
            AND period_key IS NULL AND completed = TRUE
        ) THEN v_all_complete := FALSE; EXIT; END IF;
      END IF;
    END LOOP;

    CONTINUE WHEN NOT v_all_complete;

    -- Credit reward
    PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

    -- Record mission_progress as completed (explicit INSERT — no ON CONFLICT
    -- with partial indexes, same reason as the condition_progress inserts above)
    IF v_period_key IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key = v_period_key
      ) THEN
        INSERT INTO public.mission_progress
          (mission_id, user_id, progress, completed, completed_at, period_key)
        VALUES (v_mission.id, p_user_id, 1, TRUE, now(), v_period_key);
      END IF;
    ELSE
      IF NOT EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key IS NULL
      ) THEN
        INSERT INTO public.mission_progress
          (mission_id, user_id, progress, completed, completed_at, period_key)
        VALUES (v_mission.id, p_user_id, 1, TRUE, now(), NULL);
      END IF;
    END IF;

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('mission_complete', p_user_id,
      jsonb_build_object(
        'mission_id',    v_mission.id,
        'mission_type',  v_mission.type,
        'reward_type',   v_mission.reward_type,
        'reward_amount', v_mission.reward_amount,
        'period_key',    v_period_key,
        'source',        'backfill'
      )
    );
  END LOOP;

END;
$$;

REVOKE EXECUTE ON FUNCTION public.backfill_mission_progress(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.backfill_mission_progress(uuid) TO authenticated;


-- ── 3. _backfill_count_events helper (SECURITY DEFINER, internal use) ────────
--
-- Counts past analytics/table events for a given action_type and period.
-- Extracted to avoid repeating the CASE block for Part 1 and Part 2.
--
CREATE OR REPLACE FUNCTION public._backfill_count_events(
  p_user_id     uuid,
  p_action_type text,
  p_mission_type text,
  p_day_start   timestamptz,
  p_week_start  timestamptz
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count bigint := 0;
BEGIN
  CASE p_action_type

    WHEN 'scan_qr' THEN
      SELECT COUNT(*) INTO v_count FROM public.analytics
      WHERE user_id = p_user_id AND event_type = 'qr_claim'
        AND CASE p_mission_type
              WHEN 'daily'  THEN created_at >= p_day_start  AND created_at < p_day_start  + interval '1 day'
              WHEN 'weekly' THEN created_at >= p_week_start AND created_at < p_week_start + interval '7 days'
              ELSE TRUE
            END;

    WHEN 'spin_wheel' THEN
      SELECT COUNT(*) INTO v_count FROM public.analytics
      WHERE user_id = p_user_id AND event_type = 'spin'
        AND CASE p_mission_type
              WHEN 'daily'  THEN created_at >= p_day_start  AND created_at < p_day_start  + interval '1 day'
              WHEN 'weekly' THEN created_at >= p_week_start AND created_at < p_week_start + interval '7 days'
              ELSE TRUE
            END;

    WHEN 'enter_campaign' THEN
      -- enter_campaign logs no analytics; count campaign_entries directly
      SELECT COUNT(*) INTO v_count FROM public.campaign_entries
      WHERE user_id = p_user_id
        AND CASE p_mission_type
              WHEN 'daily'  THEN created_at >= p_day_start  AND created_at < p_day_start  + interval '1 day'
              WHEN 'weekly' THEN created_at >= p_week_start AND created_at < p_week_start + interval '7 days'
              ELSE TRUE
            END;

    WHEN 'refer_user' THEN
      SELECT COUNT(*) INTO v_count FROM public.analytics
      WHERE user_id = p_user_id AND event_type = 'referral'
        AND metadata->>'role' = 'referrer'
        AND CASE p_mission_type
              WHEN 'daily'  THEN created_at >= p_day_start  AND created_at < p_day_start  + interval '1 day'
              WHEN 'weekly' THEN created_at >= p_week_start AND created_at < p_week_start + interval '7 days'
              ELSE TRUE
            END;

    WHEN 'partner_visit' THEN
      SELECT COUNT(*) INTO v_count FROM public.analytics
      WHERE user_id = p_user_id AND event_type = 'partner_visit'
        AND CASE p_mission_type
              WHEN 'daily'  THEN created_at >= p_day_start  AND created_at < p_day_start  + interval '1 day'
              WHEN 'weekly' THEN created_at >= p_week_start AND created_at < p_week_start + interval '7 days'
              ELSE TRUE
            END;

    ELSE
      v_count := 0;
  END CASE;

  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._backfill_count_events(uuid, text, text, timestamptz, timestamptz) FROM PUBLIC;
-- No GRANT needed — called only by backfill_mission_progress (SECURITY DEFINER)
