-- ============================================================================
--  Add a compulsory gender field collected at registration.
--  Stored values: 'male' | 'female' | 'prefer_not_to_say' (UI labels:
--  Male / Female / Rather not say). Column is nullable at the DB level for
--  backward-compatibility with existing rows; the consumer registration form
--  enforces it as required for new sign-ups.
-- ============================================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS gender text
    CHECK (gender IS NULL OR gender IN ('male','female','prefer_not_to_say'));

-- Recreate register_new_user with a new p_gender argument (drop the old 8-arg
-- signature first so we don't leave an ambiguous overload).
DROP FUNCTION IF EXISTS public.register_new_user(uuid, text, text, text, text, text, text, date);

CREATE OR REPLACE FUNCTION public.register_new_user(
  p_user_id uuid,
  p_phone text,
  p_full_name text DEFAULT NULL::text,
  p_email text DEFAULT NULL::text,
  p_referred_by_code text DEFAULT NULL::text,
  p_first_name text DEFAULT NULL::text,
  p_last_name text DEFAULT NULL::text,
  p_date_of_birth date DEFAULT NULL::date,
  p_gender text DEFAULT NULL::text
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_referral_code text;
  v_referred_by   uuid;
  v_first         text := public.title_case(p_first_name);
  v_last          text := public.title_case(p_last_name);
  v_full_name     text;
  v_gender        text := NULLIF(lower(trim(p_gender)), '');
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

  IF v_gender IS NOT NULL AND v_gender NOT IN ('male','female','prefer_not_to_say') THEN
    v_gender := NULL;  -- ignore unexpected values rather than fail registration
  END IF;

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
    id, full_name, first_name, last_name, date_of_birth, gender, phone, email,
    role, tier, referral_code, referred_by, welcome_ticket_claimed
  ) VALUES (
    p_user_id, v_full_name, v_first, v_last, p_date_of_birth, v_gender, trim(p_phone), p_email,
    'consumer', 'rookie', v_referral_code, v_referred_by, TRUE
  );

  INSERT INTO public.wallet (user_id, tickets) VALUES (p_user_id, 1);

  -- ── Referral rewards (both sides), from config + limits ──────────────────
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

    BEGIN
      PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);
    EXCEPTION WHEN OTHERS THEN NULL; END;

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
$function$;

GRANT EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text, text, text, date, text) TO authenticated;
