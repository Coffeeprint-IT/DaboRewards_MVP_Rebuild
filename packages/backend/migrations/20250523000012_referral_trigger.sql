-- =============================================================
-- Migration 012: Wire referral mission trigger into register_new_user
--
-- Replaces the register_new_user function from migration 006 with
-- an updated version that calls increment_mission_progress('refer_user')
-- for the REFERRER when a new user successfully registers with a
-- valid referral code.
--
-- This is the only change from the original:
--   IF v_referred_by IS NOT NULL THEN
--     PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);
--   END IF;
--
-- Requires: increment_mission_progress (migration 007) to exist first.
-- =============================================================

CREATE OR REPLACE FUNCTION public.register_new_user(
  p_user_id          uuid,
  p_full_name        text,
  p_phone            text,
  p_email            text    DEFAULT NULL,
  p_referred_by_code text    DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referral_code text;
  v_referred_by   uuid;
BEGIN
  -- Caller must be the user they are registering
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Idempotency: if the user row already exists, do nothing
  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RETURN;
  END IF;

  -- Validate inputs
  IF p_full_name IS NULL OR trim(p_full_name) = '' THEN
    RAISE EXCEPTION 'full_name_required';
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
    phone,
    email,
    role,
    tier,
    referral_code,
    referred_by,
    welcome_ticket_claimed
  ) VALUES (
    p_user_id,
    trim(p_full_name),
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
  -- The referrer earns mission credit immediately upon successful registration
  -- of the person they referred.
  IF v_referred_by IS NOT NULL THEN
    PERFORM public.increment_mission_progress(v_referred_by, 'refer_user', NULL);

    -- Log the referral analytics event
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

-- Grants are preserved from migration 006 (CREATE OR REPLACE retains them,
-- but we re-state them explicitly for clarity and deploy safety)
REVOKE EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text) TO authenticated;
