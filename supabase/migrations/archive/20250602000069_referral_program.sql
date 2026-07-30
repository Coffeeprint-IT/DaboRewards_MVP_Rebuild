-- =============================================================
-- Migration 069: real, configurable, two-sided referral program
-- =============================================================
-- Root cause being fixed: register_new_user never credited the referrer's
-- wallet (the "+100 Points" was a hard-coded UI label). This makes referral
-- rewards REAL and admin-configurable, rewards BOTH parties, records the
-- referral in the existing (previously orphaned) public.referrals table, and
-- stores only a MASKED phone in the consumer-visible analytics metadata.
-- Reuses _credit_wallet, analytics, referrals. Additive — no destructive changes.
-- =============================================================

-- ── 1. Config (single row; admin-editable) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.referral_config (
  id                     integer     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled                boolean     NOT NULL DEFAULT true,
  referrer_points        integer     NOT NULL DEFAULT 100,
  referrer_tokens        integer     NOT NULL DEFAULT 0,
  referrer_tickets       integer     NOT NULL DEFAULT 0,
  referrer_stamps        integer     NOT NULL DEFAULT 0,
  referee_points         integer     NOT NULL DEFAULT 50,
  referee_tokens         integer     NOT NULL DEFAULT 0,
  referee_tickets        integer     NOT NULL DEFAULT 0,
  referee_stamps         integer     NOT NULL DEFAULT 0,
  max_referrals_per_user integer,                 -- NULL = unlimited
  daily_referral_limit   integer,                 -- NULL = unlimited
  updated_at             timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.referral_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.referral_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS referral_config_admin_all ON public.referral_config;
CREATE POLICY referral_config_admin_all ON public.referral_config
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ── 2. Phone masking (consumer-safe) ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mask_phone(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p IS NULL OR length(p) < 9 THEN p
    ELSE left(p, 5) || '***' || right(p, 4)
  END;
$$;

-- ── 3. register_new_user — credit both sides from config, record referral ──────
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
  v_first         text := NULLIF(trim(p_first_name), '');
  v_last          text := NULLIF(trim(p_last_name), '');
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
    NULLIF(trim(p_full_name), '')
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

    -- Record the referral in the (now used) referrals table.
    INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, status, referrer_rewarded, new_user_rewarded)
    VALUES (v_referred_by, p_user_id, upper(trim(p_referred_by_code)),
            CASE WHEN v_eligible THEN 'rewarded' ELSE 'pending' END, v_eligible, v_eligible)
    ON CONFLICT (referred_user_id) DO NOTHING;

    -- Keep mission progress (separate system; harmless if no refer_user mission).
    PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);

    -- Referrer notification — masked, data-driven amounts.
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

    -- Referee welcome notification — only if they actually got something.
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

-- ── 4. Admin config read / update RPCs ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_get_referral_config()
RETURNS public.referral_config
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row public.referral_config%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  SELECT * INTO v_row FROM public.referral_config WHERE id = 1;
  RETURN v_row;
END; $$;

CREATE OR REPLACE FUNCTION public.admin_update_referral_config(
  p_enabled                boolean,
  p_referrer_points        integer,
  p_referrer_tokens        integer,
  p_referrer_tickets       integer,
  p_referrer_stamps        integer,
  p_referee_points         integer,
  p_referee_tokens         integer,
  p_referee_tickets        integer,
  p_referee_stamps         integer,
  p_max_referrals_per_user integer,
  p_daily_referral_limit   integer
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  UPDATE public.referral_config SET
    enabled = p_enabled,
    referrer_points = GREATEST(0, p_referrer_points),
    referrer_tokens = GREATEST(0, p_referrer_tokens),
    referrer_tickets = GREATEST(0, p_referrer_tickets),
    referrer_stamps = GREATEST(0, p_referrer_stamps),
    referee_points = GREATEST(0, p_referee_points),
    referee_tokens = GREATEST(0, p_referee_tokens),
    referee_tickets = GREATEST(0, p_referee_tickets),
    referee_stamps = GREATEST(0, p_referee_stamps),
    max_referrals_per_user = p_max_referrals_per_user,
    daily_referral_limit = p_daily_referral_limit,
    updated_at = now()
  WHERE id = 1;
END; $$;

REVOKE EXECUTE ON FUNCTION public.admin_get_referral_config()                                          FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_update_referral_config(boolean,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_get_referral_config()                                          TO authenticated;
GRANT  EXECUTE ON FUNCTION public.admin_update_referral_config(boolean,integer,integer,integer,integer,integer,integer,integer,integer,integer,integer) TO authenticated;
