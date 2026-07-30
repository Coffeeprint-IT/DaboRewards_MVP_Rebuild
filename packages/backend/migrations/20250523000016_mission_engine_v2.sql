-- =============================================================
-- Migration 016: Mission Engine v2
--
-- 1. Extend missions table:
--      is_repeatable  boolean DEFAULT FALSE
--      campaign_id    uuid FK → campaigns (nullable)
--      reset_strategy text   CHECK (daily|weekly|campaign|manual)
--    Add 'campaign_repeatable' to type CHECK constraint.
--
-- 2. mission_conditions table
--    Each row = one AND-condition inside a composite mission.
--    Single-condition (legacy) missions have no rows here and
--    continue using action_type / action_count on missions itself.
--
-- 3. mission_condition_progress table
--    Per-condition progress tracking (replaces / supplements
--    mission_progress for composite missions).
--    mission_progress still used as the "credited" flag for ALL types.
--
-- 4. RLS policies for new tables.
--
-- 5. Updated increment_mission_progress RPC.
--    Part 1 → legacy single-condition (unchanged logic + repeatable reset)
--    Part 2 → composite multi-condition with AND semantics + repeatable reset
-- =============================================================


-- =============================================================
-- 1a. Extend missions.type CHECK to include campaign_repeatable
-- =============================================================
ALTER TABLE public.missions
  DROP CONSTRAINT IF EXISTS missions_type_check;  -- already updated in migration 015

ALTER TABLE public.missions
  ADD CONSTRAINT missions_type_check
  CHECK (type IN ('daily', 'weekly', 'referral', 'campaign', 'partner',
                  'one_time', 'campaign_repeatable'));


-- =============================================================
-- 1b. Add new columns to missions
-- =============================================================
ALTER TABLE public.missions
  ADD COLUMN IF NOT EXISTS is_repeatable   boolean  NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS campaign_id     uuid     REFERENCES public.campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reset_strategy  text     CHECK (reset_strategy IN ('daily','weekly','campaign','manual'));


-- =============================================================
-- 2. mission_conditions
-- =============================================================
CREATE TABLE IF NOT EXISTS public.mission_conditions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id   uuid        NOT NULL REFERENCES public.missions(id) ON DELETE CASCADE,
  action_type  text        NOT NULL
                             CHECK (action_type IN (
                               'scan_qr', 'spin_wheel', 'refer_user',
                               'enter_campaign', 'partner_visit'
                             )),
  action_count integer     NOT NULL CHECK (action_count > 0),
  sort_order   integer     NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mission_conditions_mission_id
  ON public.mission_conditions(mission_id);

CREATE INDEX IF NOT EXISTS idx_mission_conditions_action_type
  ON public.mission_conditions(action_type);


-- =============================================================
-- 3. mission_condition_progress
-- =============================================================
CREATE TABLE IF NOT EXISTS public.mission_condition_progress (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id   uuid        NOT NULL REFERENCES public.missions(id) ON DELETE CASCADE,
  condition_id uuid        NOT NULL REFERENCES public.mission_conditions(id) ON DELETE CASCADE,
  user_id      uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  progress     integer     NOT NULL DEFAULT 0 CHECK (progress >= 0),
  completed    boolean     NOT NULL DEFAULT FALSE,
  period_key   text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- Unique: one row per (condition, user) for timeless missions
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_condition_user
  ON public.mission_condition_progress(condition_id, user_id)
  WHERE period_key IS NULL;

-- Unique: one row per (condition, user, period) for periodic missions
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_condition_user_period
  ON public.mission_condition_progress(condition_id, user_id, period_key)
  WHERE period_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_mcp_user_mission
  ON public.mission_condition_progress(user_id, mission_id);


-- =============================================================
-- 4. RLS
-- =============================================================
ALTER TABLE public.mission_conditions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_condition_progress  ENABLE ROW LEVEL SECURITY;

-- mission_conditions: consumers read (for display), admin writes
CREATE POLICY mc_consumer_select ON public.mission_conditions
  FOR SELECT USING (TRUE);

CREATE POLICY mc_admin_all ON public.mission_conditions
  FOR ALL USING (public.is_admin());

-- mission_condition_progress: consumers read own, admin full
CREATE POLICY mcp_consumer_select ON public.mission_condition_progress
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY mcp_admin_all ON public.mission_condition_progress
  FOR ALL USING (public.is_admin());


-- =============================================================
-- 5. Updated increment_mission_progress
--
-- PART 1 — Legacy single-condition missions
--   (no rows in mission_conditions for this mission_id)
--   Existing behaviour preserved; adds repeatable reset.
--
-- PART 2 — Composite multi-condition missions
--   a. Upsert condition-level progress in mission_condition_progress.
--   b. Mark condition complete when progress >= action_count.
--   c. Check if ALL conditions for this mission are now complete.
--   d. Guard against double-credit using mission_progress.completed.
--   e. On complete: credit reward + insert mission_progress as "credited" flag.
--   f. If is_repeatable: delete mission_progress row AND all condition
--      progress rows for this user so the cycle can replay.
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
  v_mission          RECORD;
  v_condition        RECORD;
  v_progress_row     RECORD;
  v_cond_done        RECORD;
  v_effective_period text;
  v_all_complete     boolean;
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
      -- Mark completed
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

      -- Credit reward
      PERFORM public._credit_wallet(p_user_id, v_mission.reward_type, v_mission.reward_amount);

      -- Analytics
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

      -- Repeatable reset: delete the progress row so the cycle can restart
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
      ELSE p_period_key   -- NULL for campaign_repeatable / one_time / etc.
    END;

    -- ── Step a: upsert condition progress ──────────────────────────
    IF v_effective_period IS NOT NULL THEN
      INSERT INTO public.mission_condition_progress
        (mission_id, condition_id, user_id, progress, period_key)
      VALUES (v_condition.mission_id, v_condition.condition_id, p_user_id, 1, v_effective_period)
      ON CONFLICT (condition_id, user_id, period_key)
        WHERE period_key IS NOT NULL
      DO UPDATE SET
        progress   = CASE
          WHEN mission_condition_progress.completed THEN mission_condition_progress.progress
          ELSE mission_condition_progress.progress + 1
        END,
        updated_at = now();
    ELSE
      INSERT INTO public.mission_condition_progress
        (mission_id, condition_id, user_id, progress, period_key)
      VALUES (v_condition.mission_id, v_condition.condition_id, p_user_id, 1, NULL)
      ON CONFLICT (condition_id, user_id)
        WHERE period_key IS NULL
      DO UPDATE SET
        progress   = CASE
          WHEN mission_condition_progress.completed THEN mission_condition_progress.progress
          ELSE mission_condition_progress.progress + 1
        END,
        updated_at = now();
    END IF;

    -- ── Step b: mark THIS condition complete if threshold reached ───
    IF v_effective_period IS NOT NULL THEN
      UPDATE public.mission_condition_progress
      SET completed = TRUE, updated_at = now()
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   = v_effective_period
        AND progress     >= v_condition.cond_action_count
        AND NOT completed;
    ELSE
      UPDATE public.mission_condition_progress
      SET completed = TRUE, updated_at = now()
      WHERE condition_id = v_condition.condition_id
        AND user_id      = p_user_id
        AND period_key   IS NULL
        AND progress     >= v_condition.cond_action_count
        AND NOT completed;
    END IF;

    -- ── Step c: guard against double-credit via mission_progress ────
    IF v_effective_period IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key = v_effective_period
          AND completed  = TRUE
      ) THEN
        CONTINUE;   -- already credited this cycle — skip
      END IF;
    ELSE
      IF EXISTS (
        SELECT 1 FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id
          AND user_id    = p_user_id
          AND period_key IS NULL
          AND completed  = TRUE
      ) THEN
        CONTINUE;
      END IF;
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

    -- Insert mission_progress as "credited" sentinel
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
      -- Delete the credited-flag row so next cycle can be credited again
      IF v_effective_period IS NOT NULL THEN
        DELETE FROM public.mission_progress
        WHERE mission_id = v_condition.mission_id AND user_id = p_user_id
          AND period_key = v_effective_period;
        -- Reset all condition progress for this user+mission+period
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

-- Grant stays the same (private — called by other SECURITY DEFINER functions)
REVOKE EXECUTE ON FUNCTION public.increment_mission_progress(uuid, text, text) FROM PUBLIC;
