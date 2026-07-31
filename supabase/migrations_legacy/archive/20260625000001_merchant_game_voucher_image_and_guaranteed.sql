-- ============================================================================
--  Merchant game refinements:
--   1. Voucher prizes auto-inherit the linked reward_catalog image (no manual
--      upload) — get_active_merchant_game / play_merchant_game / get_winnable_prizes
--      now COALESCE the prize image with the reward's image.
--   2. New per-prize "guaranteed_every N" pity timer: a prize set to N is awarded
--      deterministically on every Nth play of that game (across all users),
--      independent of the weighted draw. NULL = weighted-only (default).
-- ============================================================================

ALTER TABLE public.merchant_game_prizes
  ADD COLUMN IF NOT EXISTS guaranteed_every integer
    CHECK (guaranteed_every IS NULL OR guaranteed_every > 0);
COMMENT ON COLUMN public.merchant_game_prizes.guaranteed_every IS
  'If set, this prize is guaranteed on every Nth play of the game (across all users), on top of its weighted chance. NULL = weighted only.';

-- ── get_active_merchant_game: voucher image fallback in the prize list ────────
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
  v_mname           text;
  v_mlogo           text;
BEGIN
  SELECT * INTO v_game
  FROM public.merchant_games g
  WHERE g.merchant_id = p_merchant_id
    AND g.is_active = TRUE
    AND (g.starts_at IS NULL OR g.starts_at <= now())
    AND (g.ends_at   IS NULL OR g.ends_at   >= now())
  ORDER BY g.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT name, logo_url INTO v_mname, v_mlogo FROM public.merchants WHERE id = p_merchant_id;

  IF v_game.per_user_daily_limit IS NOT NULL AND v_uid IS NOT NULL THEN
    SELECT count(*) INTO v_user_plays FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND user_id = v_uid AND played_at >= date_trunc('day', now());
    IF v_user_plays >= v_game.per_user_daily_limit THEN v_already_played := true; END IF;
  END IF;

  IF v_game.daily_play_limit IS NOT NULL THEN
    SELECT count(*) INTO v_global_plays FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND played_at >= date_trunc('day', now());
    IF v_global_plays >= v_game.daily_play_limit THEN v_already_played := true; END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(
           jsonb_build_object(
             'id', p.id, 'label', p.label, 'label_ms', p.label_ms,
             'label_zh', p.label_zh,
             'image_url', COALESCE(p.image_url, rc.image_url),
             'prize_type', p.prize_type
           ) ORDER BY p.sort_order, p.id
         ), '[]'::jsonb)
  INTO v_prizes
  FROM public.merchant_game_prizes p
  LEFT JOIN public.reward_catalog rc ON rc.id = p.reward_id
  WHERE p.game_id = v_game.id AND p.is_active = TRUE;

  RETURN jsonb_build_object(
    'id', v_game.id, 'merchant_id', v_game.merchant_id,
    'merchant_name', v_mname, 'merchant_logo', v_mlogo,
    'game_type', v_game.game_type, 'title', v_game.title,
    'title_ms', v_game.title_ms, 'title_zh', v_game.title_zh,
    'theme', v_game.theme, 'can_play', NOT v_already_played, 'prizes', v_prizes
  );
END;
$function$;
GRANT EXECUTE ON FUNCTION public.get_active_merchant_game(uuid) TO anon, authenticated;

-- ── play_merchant_game: guaranteed-every pity timer + voucher image ──────────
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
  v_play_no       integer := 0;
  v_forced        boolean := false;
  v_reward        RECORD;
  v_reward_img    text := NULL;
  v_expires_at    timestamptz;
  v_code          text;
  v_redemption_id uuid := NULL;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;

  SELECT * INTO v_game FROM public.merchant_games WHERE id = p_game_id FOR UPDATE;
  IF NOT FOUND OR NOT v_game.is_active
     OR (v_game.starts_at IS NOT NULL AND v_game.starts_at > now())
     OR (v_game.ends_at   IS NOT NULL AND v_game.ends_at   < now()) THEN
    RETURN jsonb_build_object('result', 'not_available');
  END IF;

  IF v_game.per_user_daily_limit IS NOT NULL THEN
    SELECT count(*) INTO v_user_plays FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND user_id = v_uid AND played_at >= date_trunc('day', now());
    IF v_user_plays >= v_game.per_user_daily_limit THEN RETURN jsonb_build_object('result', 'limit_reached'); END IF;
  END IF;

  IF v_game.daily_play_limit IS NOT NULL THEN
    SELECT count(*) INTO v_global_plays FROM public.merchant_game_plays
    WHERE game_id = v_game.id AND played_at >= date_trunc('day', now());
    IF v_global_plays >= v_game.daily_play_limit THEN RETURN jsonb_build_object('result', 'limit_reached'); END IF;
  END IF;

  -- Pity timer: this play's ordinal across ALL users for this game.
  SELECT count(*) INTO v_play_no FROM public.merchant_game_plays WHERE game_id = v_game.id;
  v_play_no := v_play_no + 1;

  SELECT * INTO v_prize FROM public.merchant_game_prizes
  WHERE game_id = v_game.id AND is_active = TRUE
    AND guaranteed_every IS NOT NULL AND guaranteed_every > 0
    AND (v_play_no % guaranteed_every) = 0
    AND (stock_remaining IS NULL OR stock_remaining > 0)
  ORDER BY guaranteed_every ASC, sort_order ASC
  LIMIT 1;
  IF FOUND THEN v_forced := true; END IF;

  IF NOT v_forced THEN
    SELECT COALESCE(SUM(weight), 0) INTO v_total_wt
    FROM public.merchant_game_prizes
    WHERE game_id = v_game.id AND is_active = TRUE AND weight > 0
      AND (stock_remaining IS NULL OR stock_remaining > 0);

    IF v_total_wt = 0 THEN RETURN jsonb_build_object('result', 'no_prizes'); END IF;

    v_random := floor(random() * v_total_wt)::integer;
    FOR v_prize IN
      SELECT * FROM public.merchant_game_prizes
      WHERE game_id = v_game.id AND is_active = TRUE AND weight > 0
        AND (stock_remaining IS NULL OR stock_remaining > 0)
      ORDER BY id
    LOOP
      v_cumulative := v_cumulative + v_prize.weight;
      IF v_random < v_cumulative THEN EXIT; END IF;
    END LOOP;
  END IF;

  IF v_prize.id IS NULL THEN RETURN jsonb_build_object('result', 'no_prizes'); END IF;

  IF v_prize.stock_remaining IS NOT NULL THEN
    UPDATE public.merchant_game_prizes SET stock_remaining = stock_remaining - 1
    WHERE id = v_prize.id AND stock_remaining > 0;
  END IF;

  IF v_prize.prize_type IN ('points','tokens','tickets') AND v_prize.prize_amount > 0 THEN
    PERFORM public._credit_wallet(v_uid, v_prize.prize_type, v_prize.prize_amount);

  ELSIF v_prize.prize_type = 'voucher' AND v_prize.reward_id IS NOT NULL THEN
    SELECT id, name, expiry_type, expiry_days, expiry_fixed_date, stock_remaining, image_url
    INTO v_reward FROM public.reward_catalog WHERE id = v_prize.reward_id FOR UPDATE;
    IF FOUND THEN
      v_reward_img := v_reward.image_url;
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
        UPDATE public.reward_catalog SET stock_remaining = GREATEST(stock_remaining - 1, 0)
        WHERE id = v_prize.reward_id AND stock_remaining IS NOT NULL;
        INSERT INTO public.reward_redemptions (user_id, reward_id, points_spent, status, expires_at, redemption_code)
        VALUES (v_uid, v_prize.reward_id, 0, 'active', v_expires_at, v_code)
        RETURNING id INTO v_redemption_id;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.merchant_game_plays
    (game_id, user_id, merchant_id, qr_serial, prize_id, prize_type, prize_amount, reward_id, redemption_id)
  VALUES
    (v_game.id, v_uid, v_game.merchant_id, p_qr_serial, v_prize.id, v_prize.prize_type,
     v_prize.prize_amount, v_prize.reward_id, v_redemption_id);

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('merchant_game_play', v_uid, jsonb_build_object(
      'game_id', v_game.id, 'game_title', v_game.title, 'merchant_id', v_game.merchant_id,
      'game_type', v_game.game_type, 'prize_id', v_prize.id, 'prize_label', v_prize.label,
      'prize_type', v_prize.prize_type, 'prize_amount', v_prize.prize_amount,
      'reward_id', v_prize.reward_id, 'redemption_id', v_redemption_id,
      'guaranteed', v_forced, 'qr_serial', p_qr_serial
    ));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN jsonb_build_object(
    'result', 'played',
    'prize', jsonb_build_object(
      'id', v_prize.id, 'label', v_prize.label, 'label_ms', v_prize.label_ms,
      'label_zh', v_prize.label_zh,
      'image_url', COALESCE(v_prize.image_url, v_reward_img),
      'prize_type', v_prize.prize_type, 'prize_amount', v_prize.prize_amount,
      'reward_id', v_prize.reward_id
    ),
    'redemption_id', v_redemption_id
  );
END;
$function$;
GRANT EXECUTE ON FUNCTION public.play_merchant_game(uuid, text) TO authenticated;

-- ── get_winnable_prizes: voucher image fallback ──────────────────────────────
CREATE OR REPLACE FUNCTION public.get_winnable_prizes(p_limit integer DEFAULT 12)
 RETURNS TABLE(
   prize_id uuid, label text, label_ms text, label_zh text, image_url text,
   prize_type text, merchant_id uuid, merchant_name text, merchant_logo text
 )
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p.id, p.label, p.label_ms, p.label_zh,
         COALESCE(p.image_url, rc.image_url), p.prize_type,
         m.id, m.name, m.logo_url
  FROM public.merchant_game_prizes p
  JOIN public.merchant_games g ON g.id = p.game_id
  JOIN public.merchants m      ON m.id = g.merchant_id
  LEFT JOIN public.reward_catalog rc ON rc.id = p.reward_id
  WHERE p.is_active = TRUE AND p.prize_type <> 'none'
    AND g.is_active = TRUE
    AND (g.starts_at IS NULL OR g.starts_at <= now())
    AND (g.ends_at   IS NULL OR g.ends_at   >= now())
    AND (p.stock_remaining IS NULL OR p.stock_remaining > 0)
  ORDER BY p.weight DESC, p.sort_order
  LIMIT GREATEST(p_limit, 1);
$function$;
GRANT EXECUTE ON FUNCTION public.get_winnable_prizes(integer) TO anon, authenticated;
