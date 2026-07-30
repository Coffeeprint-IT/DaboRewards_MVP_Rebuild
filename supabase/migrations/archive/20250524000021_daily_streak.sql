-- =============================================================================
-- Migration 021: Daily Streak
--
-- Implements a 7-day login streak with token rewards.
-- Default schedule (editable via system_config):
--   Day 1: 1 token  Day 2: 1 token  Day 3: 2 tokens
--   Day 4: 1 token  Day 5: 1 token  Day 6: 1 token  Day 7: 3 tokens
--
-- Tables:
--   daily_streaks  — one row per user, tracks current/longest streak
--
-- RPCs:
--   claim_daily_streak(p_user_id)
--     → { result, tokens_earned, current_streak, next_reward_tokens }
--
-- RLS:
--   Consumer: read/write own row via RPC only (no direct INSERT/UPDATE)
--   Admin:    full access
-- =============================================================================

-- ── Table ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.daily_streaks (
  user_id         uuid        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  current_streak  integer     NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak  integer     NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  last_claim_date date,
  total_days      integer     NOT NULL DEFAULT 0 CHECK (total_days >= 0),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- RLS
ALTER TABLE public.daily_streaks ENABLE ROW LEVEL SECURITY;

CREATE POLICY streak_consumer_select ON public.daily_streaks
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY streak_admin_all ON public.daily_streaks
  FOR ALL USING (public.is_admin());

-- ── Helper: read reward for streak day ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.streak_day_reward(p_streak_day integer)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_config  jsonb;
  v_day_key text;
  v_reward  integer;
BEGIN
  SELECT value::jsonb INTO v_config
  FROM public.system_config
  WHERE key = 'daily_streak_rewards';

  IF v_config IS NULL THEN
    -- Fallback default schedule
    v_config := '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}'::jsonb;
  END IF;

  -- Map to 1–7 cycle
  v_day_key := 'day_' || (((p_streak_day - 1) % 7) + 1)::text;
  v_reward  := coalesce((v_config ->> v_day_key)::integer, 1);

  RETURN v_reward;
END;
$$;

-- ── RPC: claim_daily_streak ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.claim_daily_streak(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_streak_row   public.daily_streaks%ROWTYPE;
  v_today        date := current_date;
  v_yesterday    date := current_date - 1;
  v_new_streak   integer;
  v_tokens       integer;
  v_next_tokens  integer;
BEGIN
  -- Auth check: caller must be the user themselves (or admin)
  IF auth.uid() <> p_user_id AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('result', 'unauthorized');
  END IF;

  -- Get or create streak row
  SELECT * INTO v_streak_row
  FROM public.daily_streaks
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.daily_streaks (user_id, current_streak, longest_streak, last_claim_date, total_days)
    VALUES (p_user_id, 0, 0, NULL, 0)
    RETURNING * INTO v_streak_row;
  END IF;

  -- Already claimed today?
  IF v_streak_row.last_claim_date = v_today THEN
    v_next_tokens := public.streak_day_reward(v_streak_row.current_streak + 1);
    RETURN jsonb_build_object(
      'result',            'already_claimed',
      'current_streak',    v_streak_row.current_streak,
      'next_reward_tokens', v_next_tokens,
      'tokens_earned',     0
    );
  END IF;

  -- Calculate new streak
  IF v_streak_row.last_claim_date = v_yesterday THEN
    -- Consecutive day: increment
    v_new_streak := v_streak_row.current_streak + 1;
  ELSE
    -- Missed day(s) or first ever claim: reset to 1
    v_new_streak := 1;
  END IF;

  -- Tokens for this claim
  v_tokens := public.streak_day_reward(v_new_streak);

  -- Award tokens to wallet
  UPDATE public.wallet
  SET tokens = tokens + v_tokens
  WHERE user_id = p_user_id;

  -- Update streak record
  UPDATE public.daily_streaks
  SET
    current_streak  = v_new_streak,
    longest_streak  = GREATEST(longest_streak, v_new_streak),
    last_claim_date = v_today,
    total_days      = total_days + 1,
    updated_at      = now()
  WHERE user_id = p_user_id;

  -- Next day preview
  v_next_tokens := public.streak_day_reward(v_new_streak + 1);

  RETURN jsonb_build_object(
    'result',             'claimed',
    'tokens_earned',      v_tokens,
    'current_streak',     v_new_streak,
    'next_reward_tokens', v_next_tokens
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_daily_streak(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.claim_daily_streak(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.streak_day_reward(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.streak_day_reward(integer) TO authenticated;

-- Grant SELECT on daily_streaks to authenticated (RLS restricts to own row)
GRANT SELECT ON public.daily_streaks TO authenticated;

-- ── RPC: get_streak_status — returns current streak + next reward preview ───
CREATE OR REPLACE FUNCTION public.get_streak_status(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row         public.daily_streaks%ROWTYPE;
  v_today       date := current_date;
  v_can_claim   boolean;
  v_next_tokens integer;
  v_schedule    jsonb;
BEGIN
  IF auth.uid() <> p_user_id AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('result', 'unauthorized');
  END IF;

  SELECT * INTO v_row FROM public.daily_streaks WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    -- New user: never claimed
    v_can_claim   := TRUE;
    v_next_tokens := public.streak_day_reward(1);
    RETURN jsonb_build_object(
      'current_streak',     0,
      'longest_streak',     0,
      'last_claim_date',    NULL,
      'can_claim_today',    TRUE,
      'next_reward_tokens', v_next_tokens,
      'total_days',         0
    );
  END IF;

  v_can_claim   := (v_row.last_claim_date IS DISTINCT FROM v_today);
  v_next_tokens := public.streak_day_reward(
    CASE WHEN v_can_claim THEN v_row.current_streak + 1 ELSE v_row.current_streak END
  );

  RETURN jsonb_build_object(
    'current_streak',     v_row.current_streak,
    'longest_streak',     v_row.longest_streak,
    'last_claim_date',    v_row.last_claim_date,
    'can_claim_today',    v_can_claim,
    'next_reward_tokens', v_next_tokens,
    'total_days',         v_row.total_days
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_streak_status(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_streak_status(uuid) TO authenticated;
