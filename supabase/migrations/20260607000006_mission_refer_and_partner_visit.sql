-- =============================================================
-- Migration: Fix refer_user safety + implement partner_visit
--
-- Two issues found during audit:
--
-- 1. refer_user: register_new_user calls increment_mission_progress
--    without an EXCEPTION WHEN OTHERS THEN NULL wrapper. If it
--    throws for any reason it blocks user registration entirely.
--    Fix: rewrite register_new_user to wrap the call.
--
-- 2. partner_visit: action type exists in DB + admin UI but has
--    no RPC and no UI trigger — missions can be created but never
--    progress. Fix: add record_partner_visit RPC.
-- =============================================================


-- ── 1. Wrap refer_user call in register_new_user ──────────────────────────────

CREATE OR REPLACE FUNCTION public.register_new_user(
  p_user_id          uuid,
  p_phone            text,
  p_full_name        text        DEFAULT NULL,
  p_email            text        DEFAULT NULL,
  p_referred_by_code text        DEFAULT NULL,
  p_first_name       text        DEFAULT NULL,
  p_last_name        text        DEFAULT NULL,
  p_date_of_birth    date        DEFAULT NULL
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

    -- Advance refer_user mission progress (non-fatal — must not block registration)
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
$$;


-- ── 2. record_partner_visit RPC ───────────────────────────────────────────────
--
-- Called when a consumer checks in at a partner outlet. Enforces a
-- once-per-merchant-per-day cooldown so users can't farm the same
-- outlet repeatedly. Advances any active partner_visit missions.
--

CREATE OR REPLACE FUNCTION public.record_partner_visit(
  p_user_id     uuid,
  p_merchant_id uuid
)
RETURNS TABLE (
  result        text,
  next_visit_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_merchant_name text;
  v_last_visit    timestamptz;
  v_cooldown_hrs  constant integer := 24;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Verify merchant exists and is active
  SELECT name INTO v_merchant_name
  FROM public.merchants
  WHERE id = p_merchant_id AND is_active = TRUE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'merchant_not_found'::text, NULL::timestamptz;
    RETURN;
  END IF;

  -- Cooldown check: one check-in per merchant per 24 hours
  SELECT MAX(created_at) INTO v_last_visit
  FROM public.analytics
  WHERE event_type = 'partner_visit'
    AND user_id    = p_user_id
    AND (metadata->>'merchant_id')::uuid = p_merchant_id;

  IF v_last_visit IS NOT NULL AND v_last_visit > now() - (v_cooldown_hrs || ' hours')::interval THEN
    RETURN QUERY SELECT
      'cooldown'::text,
      (v_last_visit + (v_cooldown_hrs || ' hours')::interval)::timestamptz;
    RETURN;
  END IF;

  -- Record the visit in analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'partner_visit',
    p_user_id,
    jsonb_build_object(
      'merchant_id',   p_merchant_id,
      'merchant_name', v_merchant_name
    )
  );

  -- Advance partner_visit mission progress (non-fatal)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'partner_visit', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'checked_in'::text, NULL::timestamptz;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_partner_visit(uuid, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.record_partner_visit(uuid, uuid) TO authenticated;
