-- =============================================================
-- Migration 071: onboarding referral invite + name normalisation
-- =============================================================
-- Supports the redesigned onboarding flow:
--   1. title_case(): canonical name capitaliser, so first/last/full_name are
--      always stored in proper case ("adam bin ali" -> "Adam Bin Ali").
--   2. get_referral_invite(): public (pre-auth) lookup of a referral code, so
--      the new user can see who invited them + the reward they'll receive.
--   3. register_new_user(): now title-cases first/last/full_name on insert as a
--      server-side safety net (admin edits, API callers, legacy clients).
-- All additive — existing /register?ref= links keep working.
-- =============================================================

-- ── 1. Canonical name capitaliser ────────────────────────────────────────────
-- Capitalises the first letter of every whitespace-separated word and lowercases
-- the rest, collapsing repeated spaces. Returns NULL for blank input.
--   "adam bin"        -> "Adam Bin"
--   "  NUR  farah "   -> "Nur Farah"
--   "siti nur aisyah" -> "Siti Nur Aisyah"
CREATE OR REPLACE FUNCTION public.title_case(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(
    string_agg(upper(left(w, 1)) || lower(substr(w, 2)), ' ' ORDER BY ord),
    ''
  )
  FROM unnest(
    regexp_split_to_array(trim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), ' ')
  ) WITH ORDINALITY AS t(w, ord)
  WHERE w <> '';
$$;

GRANT EXECUTE ON FUNCTION public.title_case(text) TO anon, authenticated;

-- ── 2. Public referral-invite lookup (pre-auth) ──────────────────────────────
-- Lets the onboarding wizard resolve "?ref=CODE" into the referrer's first name
-- + masked phone + the referee reward, before the new user has authenticated.
-- Privacy: returns ONLY first name + masked phone (never full PII).
CREATE OR REPLACE FUNCTION public.get_referral_invite(p_code text)
RETURNS TABLE (
  valid                 boolean,
  referrer_first_name   text,
  referrer_phone_masked text,
  enabled               boolean,
  referee_points        integer,
  referee_tokens        integer,
  referee_tickets       integer,
  referee_stamps        integer
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (u.id IS NOT NULL)                                       AS valid,
    COALESCE(u.first_name, split_part(u.full_name, ' ', 1))  AS referrer_first_name,
    public.mask_phone(u.phone)                               AS referrer_phone_masked,
    COALESCE(c.enabled, true)                                AS enabled,
    COALESCE(c.referee_points, 0),
    COALESCE(c.referee_tokens, 0),
    COALESCE(c.referee_tickets, 0),
    COALESCE(c.referee_stamps, 0)
  FROM (SELECT 1) AS dummy
  LEFT JOIN public.users u
    ON u.referral_code = upper(trim(coalesce(p_code, '')))
   AND coalesce(trim(p_code), '') <> ''
  LEFT JOIN public.referral_config c ON c.id = 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_referral_invite(text) TO anon, authenticated;

-- ── 3. register_new_user — title-case names on insert (safety net) ───────────
-- Identical to migration 069 except v_first / v_last / v_full_name are run
-- through title_case() so the DB always stores canonical capitalisation.
CREATE OR REPLACE FUNCTION public.register_new_user(
  p_user_id          uuid,
  p_phone            text,
  p_full_name        text    DEFAULT NULL,
  p_email            text    DEFAULT NULL,
  p_referred_by_code text    DEFAULT NULL,
  p_first_name       text    DEFAULT NULL,
  p_last_name        text    DEFAULT NULL,
  p_date_of_birth    date    DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referral_code text;
  v_referred_by   uuid;
  v_first         text := public.title_case(p_first_name);
  v_last          text := public.title_case(p_last_name);
  v_full_name     text;
  v_cfg           public.referral_config%ROWTYPE;
  v_referrer      RECORD;
  v_eligible      boolean := false;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RETURN;
  END IF;

  v_full_name := COALESCE(
    NULLIF(trim(concat_ws(' ', v_first, v_last)), ''),
    public.title_case(p_full_name)
  );
  IF v_full_name IS NULL THEN RAISE EXCEPTION 'name_required'; END IF;
  IF p_phone IS NULL OR trim(p_phone) = '' THEN RAISE EXCEPTION 'phone_required'; END IF;

  LOOP
    v_referral_code := upper(left(md5(gen_random_uuid()::text), 8));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.users WHERE referral_code = v_referral_code);
  END LOOP;

  IF p_referred_by_code IS NOT NULL AND trim(p_referred_by_code) != '' THEN
    SELECT id INTO v_referred_by
    FROM public.users
    WHERE referral_code = upper(trim(p_referred_by_code)) AND id <> p_user_id;
  END IF;

  INSERT INTO public.users (
    id, full_name, first_name, last_name, date_of_birth, phone, email,
    role, tier, referral_code, referred_by, welcome_ticket_claimed
  ) VALUES (
    p_user_id, v_full_name, v_first, v_last, p_date_of_birth, trim(p_phone), p_email,
    'consumer', 'rookie', v_referral_code, v_referred_by, TRUE
  );

  INSERT INTO public.wallet (user_id, tickets) VALUES (p_user_id, 1);

  -- ── Referral rewards (both sides), from config + limits ──────────────────────
  IF v_referred_by IS NOT NULL THEN
    SELECT * INTO v_cfg FROM public.referral_config WHERE id = 1;
    SELECT first_name, full_name, phone INTO v_referrer FROM public.users WHERE id = v_referred_by;

    v_eligible := COALESCE(v_cfg.enabled, true)
      AND (v_cfg.max_referrals_per_user IS NULL
           OR (SELECT count(*) FROM public.referrals WHERE referrer_id = v_referred_by) < v_cfg.max_referrals_per_user)
      AND (v_cfg.daily_referral_limit IS NULL
           OR (SELECT count(*) FROM public.referrals
               WHERE referrer_id = v_referred_by AND created_at >= date_trunc('day', now())) < v_cfg.daily_referral_limit);

    IF v_eligible THEN
      IF v_cfg.referrer_points  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'points',  v_cfg.referrer_points); END IF;
      IF v_cfg.referrer_tokens  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'tokens',  v_cfg.referrer_tokens); END IF;
      IF v_cfg.referrer_tickets > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'tickets', v_cfg.referrer_tickets); END IF;
      IF v_cfg.referrer_stamps  > 0 THEN PERFORM public._credit_wallet(v_referred_by, 'stamps',  v_cfg.referrer_stamps); END IF;

      IF v_cfg.referee_points  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'points',  v_cfg.referee_points); END IF;
      IF v_cfg.referee_tokens  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'tokens',  v_cfg.referee_tokens); END IF;
      IF v_cfg.referee_tickets > 0 THEN PERFORM public._credit_wallet(p_user_id, 'tickets', v_cfg.referee_tickets); END IF;
      IF v_cfg.referee_stamps  > 0 THEN PERFORM public._credit_wallet(p_user_id, 'stamps',  v_cfg.referee_stamps); END IF;
    END IF;

    INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, status, referrer_rewarded, new_user_rewarded)
    VALUES (v_referred_by, p_user_id, upper(trim(p_referred_by_code)),
            CASE WHEN v_eligible THEN 'rewarded' ELSE 'pending' END, v_eligible, v_eligible)
    ON CONFLICT (referred_user_id) DO NOTHING;

    PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('referral', v_referred_by, jsonb_build_object(
      'role', 'referrer',
      'referred_user_id', p_user_id,
      'referred_first_name', COALESCE(v_first, split_part(v_full_name, ' ', 1)),
      'referred_phone_masked', public.mask_phone(trim(p_phone)),
      'referral_code', upper(trim(p_referred_by_code)),
      'points',  CASE WHEN v_eligible THEN v_cfg.referrer_points  ELSE 0 END,
      'tokens',  CASE WHEN v_eligible THEN v_cfg.referrer_tokens  ELSE 0 END,
      'tickets', CASE WHEN v_eligible THEN v_cfg.referrer_tickets ELSE 0 END,
      'stamps',  CASE WHEN v_eligible THEN v_cfg.referrer_stamps  ELSE 0 END
    ));

    IF v_eligible AND (COALESCE(v_cfg.referee_points,0) + COALESCE(v_cfg.referee_tokens,0)
                       + COALESCE(v_cfg.referee_tickets,0) + COALESCE(v_cfg.referee_stamps,0)) > 0 THEN
      INSERT INTO public.analytics (event_type, user_id, metadata)
      VALUES ('referral', p_user_id, jsonb_build_object(
        'role', 'referee',
        'referrer_first_name', COALESCE(v_referrer.first_name, split_part(v_referrer.full_name, ' ', 1)),
        'referrer_phone_masked', public.mask_phone(v_referrer.phone),
        'points',  v_cfg.referee_points,
        'tokens',  v_cfg.referee_tokens,
        'tickets', v_cfg.referee_tickets,
        'stamps',  v_cfg.referee_stamps
      ));
    END IF;
  END IF;

  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES ('login', p_user_id, jsonb_build_object('new_user', true, 'referred_by', v_referred_by));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text, text, text, date) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text, text, text, date) TO authenticated;
