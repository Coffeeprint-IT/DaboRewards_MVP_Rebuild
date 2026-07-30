-- =============================================================
-- Migration 006: register_new_user RPC
-- Called after successful Supabase phone OTP verification when
-- no public.users row exists for the authenticated uid.
-- Creates user row + wallet + credits 1 welcome ticket.
-- Idempotent: safe to call twice (second call is a no-op).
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
    -- Silently ignore invalid/self-referral codes (v_referred_by stays NULL)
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
    TRUE               -- set TRUE now; welcome ticket credited below
  );

  -- Create wallet with 1 welcome ticket; all other balances start at 0
  INSERT INTO public.wallet (user_id, tickets)
  VALUES (p_user_id, 1);

  -- Log registration analytics event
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

REVOKE EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.register_new_user(uuid, text, text, text, text) TO authenticated;
