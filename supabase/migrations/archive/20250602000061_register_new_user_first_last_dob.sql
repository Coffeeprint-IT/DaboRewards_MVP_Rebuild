-- =============================================================
-- Migration 061: register_new_user — capture first/last/DOB at signup
-- =============================================================
-- Extends register_new_user to accept p_first_name, p_last_name and
-- p_date_of_birth, while remaining BACKWARD COMPATIBLE with the old
-- 5-argument call (p_full_name only) used by currently-deployed builds.
--
-- full_name is DERIVED: first + ' ' + last when provided, otherwise the
-- supplied p_full_name. This keeps full_name as a synced compatibility
-- field — callers never set it directly going forward.
--
-- Because Postgres cannot CREATE OR REPLACE a function with a changed
-- argument list (it would create a second overload and make PostgREST
-- calls ambiguous), we DROP the old 5-arg signature first, then create
-- one superset function. The app calls this RPC by NAMED arguments, so
-- positional order is irrelevant and old clients keep working.
--
-- Logic is otherwise identical to migration 012 (referral, wallet,
-- analytics) — only input handling and the INSERT column list changed.
-- =============================================================

DROP FUNCTION IF EXISTS public.register_new_user(uuid, text, text, text, text);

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
BEGIN
  -- Caller must be the user they are registering
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Idempotency: if the user row already exists, do nothing
  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RETURN;
  END IF;

  -- Derive full_name: prefer first + last, fall back to legacy p_full_name.
  v_full_name := COALESCE(
    NULLIF(trim(concat_ws(' ', v_first, v_last)), ''),
    NULLIF(trim(p_full_name), '')
  );

  -- Validate inputs
  IF v_full_name IS NULL THEN
    RAISE EXCEPTION 'name_required';   -- need either first/last or full_name
  END IF;
  IF p_phone IS NULL OR trim(p_phone) = '' THEN
    RAISE EXCEPTION 'phone_required';
  END IF;

  -- Generate a unique 8-char uppercase alphanumeric referral code
  LOOP
    v_referral_code := upper(left(md5(gen_random_uuid()::text), 8));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.users WHERE referral_code = v_referral_code
    );
  END LOOP;

  -- Resolve referrer UUID from the supplied referral code
  IF p_referred_by_code IS NOT NULL AND trim(p_referred_by_code) != '' THEN
    SELECT id INTO v_referred_by
    FROM public.users
    WHERE referral_code = upper(trim(p_referred_by_code))
      AND id <> p_user_id;
    -- Silently ignores invalid / self-referral codes (v_referred_by stays NULL)
  END IF;

  -- Insert the user profile row
  INSERT INTO public.users (
    id,
    full_name,
    first_name,
    last_name,
    date_of_birth,
    phone,
    email,
    role,
    tier,
    referral_code,
    referred_by,
    welcome_ticket_claimed
  ) VALUES (
    p_user_id,
    v_full_name,
    v_first,
    v_last,
    p_date_of_birth,
    trim(p_phone),
    p_email,
    'consumer',
    'rookie',
    v_referral_code,
    v_referred_by,
    TRUE
  );

  -- Create wallet with 1 welcome ticket; all other balances start at 0
  INSERT INTO public.wallet (user_id, tickets)
  VALUES (p_user_id, 1);

  -- Advance 'refer_user' mission progress for the referrer (if any).
  IF v_referred_by IS NOT NULL THEN
    PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);

    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES (
      'referral',
      v_referred_by,
      jsonb_build_object(
        'referred_user_id', p_user_id,
        'referral_code',    upper(trim(p_referred_by_code))
      )
    );
  END IF;

  -- Log registration analytics event for the new user
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'login',
    p_user_id,
    jsonb_build_object(
      'new_user',     true,
      'referred_by',  v_referred_by
    )
  );
END;
$$;

-- Re-state grants (DROP removed the old grants).
REVOKE EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text, text, text, date) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text, text, text, date) TO authenticated;
