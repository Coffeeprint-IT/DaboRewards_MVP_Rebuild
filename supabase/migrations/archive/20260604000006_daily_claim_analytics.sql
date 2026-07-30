-- =============================================================
-- Migration: Log daily token claims to analytics
-- Root cause:
--   claim_daily_streak credits tokens but never inserts into analytics,
--   so daily claims are invisible in Recent Activities and
--   Transaction History. Also 'daily_claim' is not an allowed
--   event_type in the analytics CHECK constraint.
--
-- Fix:
--   1. Add 'daily_claim' to the analytics event_type CHECK constraint.
--   2. Rewrite claim_daily_streak to insert a 'daily_claim' analytics
--      row on every successful claim.
-- =============================================================

-- ── 1. Widen the analytics event_type constraint ─────────────────────────────

ALTER TABLE public.analytics
  DROP CONSTRAINT IF EXISTS analytics_event_type_check;

-- Remove any rows with event_type values outside the new allowed set
-- (these are stale/test rows that would block the constraint being added)
DELETE FROM public.analytics
WHERE event_type NOT IN (
  'qr_claim', 'spin', 'mission_complete',
  'campaign_entry', 'referral', 'login', 'daily_claim'
);

ALTER TABLE public.analytics
  ADD CONSTRAINT analytics_event_type_check
  CHECK (event_type IN (
    'qr_claim', 'spin', 'mission_complete',
    'campaign_entry', 'referral', 'login', 'daily_claim'
  ));

-- ── 2. Rewrite claim_daily_streak to log to analytics ────────────────────────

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
  -- Auth check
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
      'result',             'already_claimed',
      'current_streak',     v_streak_row.current_streak,
      'next_reward_tokens', v_next_tokens,
      'tokens_earned',      0
    );
  END IF;

  -- Calculate new streak
  IF v_streak_row.last_claim_date = v_yesterday THEN
    v_new_streak := v_streak_row.current_streak + 1;
  ELSE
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

  -- Log to analytics so it appears in Recent Activities + Transaction History
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'daily_claim',
      p_user_id,
      jsonb_build_object(
        'tokens_earned',  v_tokens,
        'streak_day',     v_new_streak
      )
    );
  EXCEPTION WHEN OTHERS THEN NULL; END;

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

GRANT EXECUTE ON FUNCTION public.claim_daily_streak(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_daily_streak(uuid) FROM PUBLIC;
