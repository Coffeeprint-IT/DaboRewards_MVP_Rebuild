-- ============================================================================
--  Merchant Gamification Platform (generic, reusable — NO merchant-specific
--  hardcoding).
--
--  A merchant can run a game (scratch card v1; spin / instant_win plug in later
--  as alternate game_type renderers over the SAME tables + RPCs). After a user
--  claims any of the merchant's QRs, the consumer app looks up the merchant's
--  active in-window game and plays it. Prizes are drawn by integer weight using
--  the same cumulative-weight algorithm as spin_wheel. Prizes can grant
--  points / tokens / tickets, mint a reward_catalog voucher (which flows into
--  the existing "Use Now" redemption screen), or be a no-win ('none').
--
--  This is ADDITIVE to the existing Dabo reward grant — the game never alters
--  what claim_qr already awarded.
--
--  Tables : merchant_games, merchant_game_prizes, merchant_game_plays
--  RPCs   : get_active_merchant_game(merchant_id), play_merchant_game(game_id, qr_serial)
-- ============================================================================

-- ── 1. Tables ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.merchant_games (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id          uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  game_type            text NOT NULL DEFAULT 'scratch'
                         CHECK (game_type IN ('scratch','spin','instant_win')),
  title                text NOT NULL,
  title_ms             text,
  title_zh             text,
  -- visual theme: { primary, accent, banner_url, cover_image, foil_color }
  theme                jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active            boolean NOT NULL DEFAULT true,
  starts_at            timestamptz,
  ends_at              timestamptz,
  -- total plays/day across ALL users (NULL = unlimited)
  daily_play_limit     integer CHECK (daily_play_limit IS NULL OR daily_play_limit > 0),
  -- plays/day per single user (NULL = unlimited)
  per_user_daily_limit integer CHECK (per_user_daily_limit IS NULL OR per_user_daily_limit > 0),
  created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_merchant_games_merchant
  ON public.merchant_games(merchant_id);

CREATE TABLE IF NOT EXISTS public.merchant_game_prizes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id         uuid NOT NULL REFERENCES public.merchant_games(id) ON DELETE CASCADE,
  label           text NOT NULL,
  label_ms        text,
  label_zh        text,
  image_url       text,
  prize_type      text NOT NULL
                    CHECK (prize_type IN ('points','tokens','tickets','voucher','none')),
  prize_amount    integer NOT NULL DEFAULT 0 CHECK (prize_amount >= 0),
  -- for prize_type = 'voucher': links the existing reward_catalog item
  reward_id       uuid REFERENCES public.reward_catalog(id) ON DELETE SET NULL,
  -- probability weight (same engine as spin_segments.weight)
  weight          integer NOT NULL DEFAULT 1 CHECK (weight >= 0),
  -- optional per-prize stock; NULL = unlimited. When 0 the prize drops out of
  -- the draw and its weight is redistributed to the rest (relative odds hold).
  stock_total     integer CHECK (stock_total IS NULL OR stock_total >= 0),
  stock_remaining integer CHECK (stock_remaining IS NULL OR stock_remaining >= 0),
  is_active       boolean NOT NULL DEFAULT true,
  sort_order      integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mgp_game ON public.merchant_game_prizes(game_id);

CREATE TABLE IF NOT EXISTS public.merchant_game_plays (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id       uuid NOT NULL REFERENCES public.merchant_games(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL,
  merchant_id   uuid NOT NULL,
  qr_serial     text,
  prize_id      uuid REFERENCES public.merchant_game_prizes(id) ON DELETE SET NULL,
  prize_type    text,
  prize_amount  integer,
  reward_id     uuid,
  redemption_id uuid,
  played_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mgplays_game_day ON public.merchant_game_plays(game_id, played_at);
CREATE INDEX IF NOT EXISTS idx_mgplays_user_day ON public.merchant_game_plays(user_id, game_id, played_at);

-- ── 2. RLS ───────────────────────────────────────────────────────────────────
-- Mirrors the spin_segments / merchants model: consumers read active rows,
-- admins have full access, users see their own plays. The RPCs below are
-- SECURITY DEFINER so they bypass RLS for the actual draw/credit.

ALTER TABLE public.merchant_games       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_game_prizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_game_plays  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mg_consumer_select ON public.merchant_games;
DROP POLICY IF EXISTS mg_admin_all       ON public.merchant_games;
CREATE POLICY mg_consumer_select ON public.merchant_games FOR SELECT USING (is_active = TRUE);
CREATE POLICY mg_admin_all       ON public.merchant_games FOR ALL    USING (public.is_admin());

DROP POLICY IF EXISTS mgp_consumer_select ON public.merchant_game_prizes;
DROP POLICY IF EXISTS mgp_admin_all       ON public.merchant_game_prizes;
CREATE POLICY mgp_consumer_select ON public.merchant_game_prizes FOR SELECT USING (is_active = TRUE);
CREATE POLICY mgp_admin_all       ON public.merchant_game_prizes FOR ALL    USING (public.is_admin());

DROP POLICY IF EXISTS mgplays_user_select ON public.merchant_game_plays;
DROP POLICY IF EXISTS mgplays_admin_all   ON public.merchant_game_plays;
CREATE POLICY mgplays_user_select ON public.merchant_game_plays FOR SELECT USING (user_id = auth.uid());
CREATE POLICY mgplays_admin_all   ON public.merchant_game_plays FOR ALL    USING (public.is_admin());

-- ── 3. Analytics event types ─────────────────────────────────────────────────
-- Add 'merchant_game_play' (and 'reward_redeem', which use_my_reward already
-- emits but was never whitelisted, so it was being silently dropped).
ALTER TABLE public.analytics DROP CONSTRAINT IF EXISTS analytics_event_type_check;
ALTER TABLE public.analytics ADD CONSTRAINT analytics_event_type_check CHECK (
  event_type = ANY (ARRAY[
    'qr_claim'::text, 'spin'::text, 'mission_complete'::text, 'campaign_entry'::text,
    'referral'::text, 'login'::text, 'reward_redemption'::text, 'daily_claim'::text,
    'partner_visit'::text, 'reward_redeem'::text, 'merchant_game_play'::text
  ])
);

-- ── 4. get_active_merchant_game(merchant_id) ─────────────────────────────────
-- Returns the single active, in-window game for a merchant plus its visible
-- prize pool (labels/images only — NOT weights/odds), and whether the caller
-- still has plays left today. Returns NULL when the merchant has no live game.
CREATE OR REPLACE FUNCTION public.get_active_merchant_game(p_merchant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_game            RECORD;
  v_uid             uuid := auth.uid();
  v_user_plays      integer := 0;
  v_global_plays    integer := 0;
  v_already_played  boolean := false;
  v_prizes          jsonb;
BEGIN
  SELECT * INTO v_game
  FROM public.merchant_games g
  WHERE g.merchant_id = p_merchant_id
    AND g.is_active = TRUE
    AND (g.starts_at IS NULL OR g.starts_at <= now())
    AND (g.ends_at   IS NULL OR g.ends_at   >= now())
  ORDER BY g.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Per-user daily cap
  IF v_game.per_user_daily_limit IS NOT NULL AND v_uid IS NOT NULL THEN
    SELECT count(*) INTO v_user_plays
    FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND user_id = v_uid
      AND played_at >= date_trunc('day', now());
    IF v_user_plays >= v_game.per_user_daily_limit THEN
      v_already_played := true;
    END IF;
  END IF;

  -- Global daily cap
  IF v_game.daily_play_limit IS NOT NULL THEN
    SELECT count(*) INTO v_global_plays
    FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND played_at >= date_trunc('day', now());
    IF v_global_plays >= v_game.daily_play_limit THEN
      v_already_played := true;
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(
           jsonb_build_object(
             'id', p.id, 'label', p.label, 'label_ms', p.label_ms,
             'label_zh', p.label_zh, 'image_url', p.image_url,
             'prize_type', p.prize_type
           ) ORDER BY p.sort_order, p.id
         ), '[]'::jsonb)
  INTO v_prizes
  FROM public.merchant_game_prizes p
  WHERE p.game_id = v_game.id AND p.is_active = TRUE;

  RETURN jsonb_build_object(
    'id',            v_game.id,
    'merchant_id',   v_game.merchant_id,
    'game_type',     v_game.game_type,
    'title',         v_game.title,
    'title_ms',      v_game.title_ms,
    'title_zh',      v_game.title_zh,
    'theme',         v_game.theme,
    'can_play',      NOT v_already_played,
    'prizes',        v_prizes
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_active_merchant_game(uuid) TO anon, authenticated;

-- ── 5. play_merchant_game(game_id, qr_serial) ────────────────────────────────
-- Enforces window + daily/per-user limits, draws a weighted prize (skipping
-- out-of-stock prizes so odds redistribute), grants it, records the play, and
-- logs analytics. Returns the winning prize for the reveal animation.
CREATE OR REPLACE FUNCTION public.play_merchant_game(p_game_id uuid, p_qr_serial text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid           uuid := auth.uid();
  v_game          RECORD;
  v_prize         RECORD;
  v_total_wt      integer := 0;
  v_random        integer;
  v_cumulative    integer := 0;
  v_user_plays    integer := 0;
  v_global_plays  integer := 0;
  v_reward        RECORD;
  v_expires_at    timestamptz;
  v_code          text;
  v_redemption_id uuid := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  SELECT * INTO v_game FROM public.merchant_games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND OR NOT v_game.is_active
     OR (v_game.starts_at IS NOT NULL AND v_game.starts_at > now())
     OR (v_game.ends_at   IS NOT NULL AND v_game.ends_at   < now()) THEN
    RETURN jsonb_build_object('result', 'not_available');
  END IF;

  -- Per-user daily cap
  IF v_game.per_user_daily_limit IS NOT NULL THEN
    SELECT count(*) INTO v_user_plays
    FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND user_id = v_uid
      AND played_at >= date_trunc('day', now());
    IF v_user_plays >= v_game.per_user_daily_limit THEN
      RETURN jsonb_build_object('result', 'limit_reached');
    END IF;
  END IF;

  -- Global daily cap
  IF v_game.daily_play_limit IS NOT NULL THEN
    SELECT count(*) INTO v_global_plays
    FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND played_at >= date_trunc('day', now());
    IF v_global_plays >= v_game.daily_play_limit THEN
      RETURN jsonb_build_object('result', 'limit_reached');
    END IF;
  END IF;

  -- Total weight of eligible prizes (active AND in stock). Out-of-stock prizes
  -- are excluded so the remaining prizes keep correct relative odds.
  SELECT COALESCE(SUM(weight), 0) INTO v_total_wt
  FROM public.merchant_game_prizes
  WHERE game_id = v_game.id AND is_active = TRUE AND weight > 0
    AND (stock_remaining IS NULL OR stock_remaining > 0);

  IF v_total_wt = 0 THEN
    RETURN jsonb_build_object('result', 'no_prizes');
  END IF;

  v_random := floor(random() * v_total_wt)::integer;

  FOR v_prize IN
    SELECT * FROM public.merchant_game_prizes
    WHERE game_id = v_game.id AND is_active = TRUE AND weight > 0
      AND (stock_remaining IS NULL OR stock_remaining > 0)
    ORDER BY id
  LOOP
    v_cumulative := v_cumulative + v_prize.weight;
    IF v_random < v_cumulative THEN
      EXIT;
    END IF;
  END LOOP;

  -- Decrement prize stock if tracked
  IF v_prize.stock_remaining IS NOT NULL THEN
    UPDATE public.merchant_game_prizes
    SET stock_remaining = stock_remaining - 1
    WHERE id = v_prize.id AND stock_remaining > 0;
  END IF;

  -- Grant the prize
  IF v_prize.prize_type IN ('points','tokens','tickets') AND v_prize.prize_amount > 0 THEN
    PERFORM public._credit_wallet(v_uid, v_prize.prize_type, v_prize.prize_amount);

  ELSIF v_prize.prize_type = 'voucher' AND v_prize.reward_id IS NOT NULL THEN
    -- Mint a reward_redemptions row (free, points_spent = 0) that flows into the
    -- existing "Use Now" screen. Mirrors redeem_reward's expiry/code logic.
    SELECT id, name, expiry_type, expiry_days, expiry_fixed_date, stock_remaining
    INTO v_reward
    FROM public.reward_catalog
    WHERE id = v_prize.reward_id
    FOR UPDATE;

    IF FOUND THEN
      v_expires_at := CASE
        WHEN COALESCE(v_reward.expiry_type, 'days_after_redemption') = 'none' THEN NULL
        WHEN v_reward.expiry_type IN ('fixed_date','fixed_datetime') THEN v_reward.expiry_fixed_date
        ELSE now() + (COALESCE(v_reward.expiry_days, 30) || ' days')::interval
      END;

      LOOP
        v_code := 'RDM-' || upper(left(md5(gen_random_uuid()::text), 8));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.reward_redemptions WHERE redemption_code = v_code);
      END LOOP;

      IF v_reward.stock_remaining IS NULL OR v_reward.stock_remaining > 0 THEN
        UPDATE public.reward_catalog
        SET stock_remaining = GREATEST(stock_remaining - 1, 0)
        WHERE id = v_prize.reward_id AND stock_remaining IS NOT NULL;

        INSERT INTO public.reward_redemptions (user_id, reward_id, points_spent, status, expires_at, redemption_code)
        VALUES (v_uid, v_prize.reward_id, 0, 'active', v_expires_at, v_code)
        RETURNING id INTO v_redemption_id;
      END IF;
    END IF;
  END IF;  -- 'none' grants nothing

  -- Record the play (source of truth for limits + audit)
  INSERT INTO public.merchant_game_plays
    (game_id, user_id, merchant_id, qr_serial, prize_id, prize_type, prize_amount, reward_id, redemption_id)
  VALUES
    (v_game.id, v_uid, v_game.merchant_id, p_qr_serial, v_prize.id, v_prize.prize_type,
     v_prize.prize_amount, v_prize.reward_id, v_redemption_id);

  -- Analytics (non-fatal)
  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('merchant_game_play', v_uid, jsonb_build_object(
      'game_id', v_game.id, 'merchant_id', v_game.merchant_id, 'game_type', v_game.game_type,
      'prize_id', v_prize.id, 'prize_type', v_prize.prize_type, 'prize_amount', v_prize.prize_amount,
      'reward_id', v_prize.reward_id, 'redemption_id', v_redemption_id, 'qr_serial', p_qr_serial
    ));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN jsonb_build_object(
    'result', 'played',
    'prize', jsonb_build_object(
      'id', v_prize.id, 'label', v_prize.label, 'label_ms', v_prize.label_ms,
      'label_zh', v_prize.label_zh, 'image_url', v_prize.image_url,
      'prize_type', v_prize.prize_type, 'prize_amount', v_prize.prize_amount,
      'reward_id', v_prize.reward_id
    ),
    'redemption_id', v_redemption_id
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.play_merchant_game(uuid, text) TO authenticated;
