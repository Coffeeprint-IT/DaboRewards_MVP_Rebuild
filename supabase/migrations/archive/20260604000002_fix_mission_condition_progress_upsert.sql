-- =============================================================
-- Migration: Fix mission_condition_progress upsert reliability
-- Root cause:
--   ON CONFLICT (condition_id, user_id) WHERE period_key IS NULL
--   requires an EXACT matching partial unique index.  If that index
--   was skipped or replaced by a non-partial index during deployment,
--   PostgreSQL throws "no unique constraint matching ON CONFLICT" which
--   is silently swallowed by the EXCEPTION handler — so spin & campaign
--   actions never advance composite mission progress.
--
-- Fix:
--   1. Drop and recreate both partial unique indexes explicitly.
--   2. Rewrite increment_mission_progress to use explicit
--      SELECT → INSERT / UPDATE logic instead of ON CONFLICT with
--      a partial-index predicate, making it robust regardless of
--      index state at deploy time.
-- =============================================================

-- ── 1. Guarantee correct partial unique indexes ──────────────────────────────

DROP INDEX IF EXISTS public.uq_mcp_condition_user;
DROP INDEX IF EXISTS public.uq_mcp_condition_user_period;

CREATE UNIQUE INDEX uq_mcp_condition_user
  ON public.mission_condition_progress(condition_id, user_id)
  WHERE period_key IS NULL;

CREATE UNIQUE INDEX uq_mcp_condition_user_period
  ON public.mission_condition_progress(condition_id, user_id, period_key)
  WHERE period_key IS NOT NULL;

-- ── 2. Rewrite increment_mission_progress ────────────────────────────────────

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
  v_mission          RECORD;
  v_condition        RECORD;
  v_progress_row     RECORD;
  v_cond_done        RECORD;
  v_effective_period text;
  v_all_complete     boolean;
  v_existing_prog    integer;
  v_existing_done    boolean;
BEGIN
  -- ================================================================
  -- PART 1 — Legacy single-condition missions
  -- ================================================================
  FOR v_mission IN
    SELECT id, type, action_count, reward_type, reward_amount,
           is_repeatable, reset_strategy
    FROM public.missions
    WHERE is_active   = TRUE
      AND action_type = p_action_type
      AND (valid_from  IS NULL OR valid_from  <= now())
      AND (valid_until IS NULL OR valid_until >  now())
      AND NOT EXISTS (
        SELECT 1 FROM public.mission_conditions mc
        WHERE mc.mission_id = missions.id
      )
  LOOP
    v_effective_period := CASE v_mission.type
      WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
      ELSE p_period_key
    END;

    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES (v_mission.id, p_user_id, 1, v_effective_period)
      ON CONFLICT (mission_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress
          ELSE mission_progress.progress + 1
        END;
    ELSE
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, period_key)
      VALUES (v_mission.id, p_user_id, 1, NULL)
      ON CONFLICT (mission_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET
        progress = CASE
          WHEN mission_progress.completed THEN mission_progress.progress
          ELSE mission_progress.progress + 1
        END;
    END IF;

    -- Read back
    IF v_effective_period IS NOT NULL THEN
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id AND user_id = p_user_id
        AND period_key = v_effective_period;
    ELSE
      SELECT progress, completed INTO v_progress_row
      FROM public.mission_progress
      WHERE mission_id = v_mission.id AND user_id = p_user_id
        AND period_key IS NULL;
    END IF;

    -- Complete check
    IF NOT v_progress_row.completed
       AND v_progress_row.progress >= v_mission.action_count
    THEN
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key = v_effective_period;
      ELSE
        UPDATE public.mission_progress
        SET completed = TRUE, completed_at = now()
        WHERE mission_id = v_mission.id AND user_id = p_user_id
          AND period_key IS NULL;
      END IF;

      PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

      INSERT INTO public.analytics (event_type, user_id, metadata)
      VALUES ('mission_complete', p_user_id,
        jsonb_build_object(
          'mission_id',    v_mission.id,
          'mission_type',  v_mission.type,
          'reward_type',   v_mission.reward_type,
          'reward_amount', v_mission.reward_amount,
          'period_key',    v_effective_period,
          'is_repeatable', v_mission.is_repeatable
        )
      );

      IF v_mission.is_repeatable THEN
        IF v_effective_period IS NOT NULL THEN
          DELETE FROM public.mission_progress
          WHERE mission_id = v_mission.id AND user_id = p_user_id
            AND period_key = v_effective_period;
        ELSE
          DELETE FROM public.mission_progress
          WHERE mission_id = v_mission.id AND user_id = p_user_id
            AND period_key IS NULL;
        END IF;
      END IF;
    END IF;
  END LOOP;


  -- ================================================================
  -- PART 2 — Composite multi-condition missions
  --          Uses explicit SELECT + INSERT/UPDATE instead of
  --          ON CONFLICT with partial-index predicate.
  -- ================================================================
  FOR v_condition IN
    SELECT
      mc.id            AS condition_id,
      mc.mission_id,
      mc.action_count  AS cond_action_count,
      m.type           AS mission_type,
      m.reward_type,
      m.reward_amount,
      m.is_repeatable,
      m.campaign_id,
      m.reset_strategy
    FROM public.mission_conditions mc
    JOIN public.missions m ON m.id = mc.mission_id
    WHERE mc.action_type = p_action_type
      AND m.is_active    = TRUE
      AND (m.valid_from  IS NULL OR m.valid_from  <= now())
      AND (m.valid_until IS NULL OR m.valid_until >  now())
  LOOP
    v_effective_period := CASE v_condition.mission_type
      WHEN 'daily'  THEN to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD')
      WHEN 'weekly' THEN to_char(now() AT TIME ZONE 'UTC', 'IYYY-"W"IW')
      ELSE p_period_key
    END;

    -- ── Step a: explicit SELECT → INSERT or UPDATE (avoids partial-index ON CONFLICT) ──
    IF v_effective_period IS NOT NULL THEN
      SELECT progress, completed
        INTO v_existing_prog, v_existing_done
      FROM public.mission_condition_progress
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   = v_effective_period;
    ELSE
      SELECT progress, completed
        INTO v_existing_prog, v_existing_done
      FROM public.mission_condition_progress
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   IS NULL;
    END IF;

    IF NOT FOUND THEN
      -- First time: insert with progress = 1
      INSERT INTO public.mission_condition_progress
        (mission_id, condition_id, user_id, progress, period_key)
      VALUES (v_condition.mission_id, v_condition.condition_id, p_user_id, 1, v_effective_period);
      v_existing_prog := 1;
      v_existing_done := FALSE;
    ELSIF NOT v_existing_done THEN
      -- Already exists and not yet complete: increment
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_condition_progress
        SET progress = progress + 1, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   = v_effective_period;
      ELSE
        UPDATE public.mission_condition_progress
        SET progress = progress + 1, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   IS NULL;
      END IF;
      v_existing_prog := v_existing_prog + 1;
    END IF;

    -- ── Step b: mark THIS condition complete if threshold reached ───
    IF NOT v_existing_done AND v_existing_prog >= v_condition.cond_action_count THEN
      IF v_effective_period IS NOT NULL THEN
        UPDATE public.mission_condition_progress
        SET completed = TRUE, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   = v_effective_period;
      ELSE
        UPDATE public.mission_condition_progress
        SET completed = TRUE, updated_at = now()
        WHERE condition_id = v_condition.condition_id
          AND user_id      = p_user_id
          AND period_key   IS NULL;
      END IF;
    END IF;

    -- ── Step c: guard against double-credit via mission_progress ────
    IF v_effective_period IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key = v_effective_period
          AND completed  = TRUE
      ) THEN CONTINUE; END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key IS NULL
          AND completed  = TRUE
      ) THEN CONTINUE; END IF;
    END IF;

    -- ── Step d: check ALL conditions are complete ───────────────────
    v_all_complete := TRUE;
    FOR v_cond_done IN
      SELECT mc2.id AS cid
      FROM public.mission_conditions mc2
      WHERE mc2.mission_id = v_condition.mission_id
    LOOP
      IF v_effective_period IS NOT NULL THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress mcp
          WHERE mcp.condition_id = v_cond_done.cid
            AND mcp.user_id      = p_user_id
            AND mcp.period_key   = v_effective_period
            AND mcp.completed    = TRUE
        ) THEN
          v_all_complete := FALSE;
          EXIT;
        END IF;
      ELSE
        IF NOT EXISTS (
          SELECT 1 FROM public.mission_condition_progress mcp
          WHERE mcp.condition_id = v_cond_done.cid
            AND mcp.user_id      = p_user_id
            AND mcp.period_key   IS NULL
            AND mcp.completed    = TRUE
        ) THEN
          v_all_complete := FALSE;
          EXIT;
        END IF;
      END IF;
    END LOOP;

    CONTINUE WHEN NOT v_all_complete;

    -- ── Step e: credit reward + record credited flag ────────────────
    PERFORM public._credit_wallet(p_user_id, v_condition.reward_type, v_condition.reward_amount);

    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, completed, completed_at, period_key)
      VALUES (v_condition.mission_id, p_user_id, 1, TRUE, now(), v_effective_period)
      ON CONFLICT (mission_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET completed = TRUE, completed_at = now();
    ELSE
      INSERT INTO public.mission_progress
        (mission_id, user_id, progress, completed, completed_at, period_key)
      VALUES (v_condition.mission_id, p_user_id, 1, TRUE, now(), NULL)
      ON CONFLICT (mission_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET completed = TRUE, completed_at = now();
    END IF;

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('mission_complete', p_user_id,
      jsonb_build_object(
        'mission_id',    v_condition.mission_id,
        'mission_type',  v_condition.mission_type,
        'reward_type',   v_condition.reward_type,
        'reward_amount', v_condition.reward_amount,
        'period_key',    v_effective_period,
        'is_repeatable', v_condition.is_repeatable,
        'campaign_id',   v_condition.campaign_id
      )
    );

    -- ── Step f: repeatable reset ─────────────────────────────────────
    IF v_condition.is_repeatable THEN
      IF v_effective_period IS NOT NULL THEN
        DELETE FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key = v_effective_period;
        DELETE FROM public.mission_condition_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key = v_effective_period;
      ELSE
        DELETE FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key IS NULL;
        DELETE FROM public.mission_condition_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key IS NULL;
      END IF;
    END IF;

  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_mission_progress(uuid, text, text) TO authenticated;
