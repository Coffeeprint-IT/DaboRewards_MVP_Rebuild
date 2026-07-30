-- ============================================================================
--  Account-tied onboarding state.
--
--  The first-run onboarding was previously gated on a device localStorage flag,
--  which broke when a second new account registered on the same device (the
--  flag was already set, so they never saw it). Onboarding must be tied to the
--  ACCOUNT, not the browser/device.
--
--  This adds users.onboarded_at:
--    • NULL      → account has not completed onboarding yet (show it once)
--    • timestamp → already onboarded (never show again)
--
--  All EXISTING users are backfilled as already-onboarded, so only accounts
--  created AFTER this migration (genuinely new registrations) will see it.
-- ============================================================================

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS onboarded_at timestamptz;

-- Existing users should NOT be shown onboarding (they already know the app).
UPDATE public.users
   SET onboarded_at = COALESCE(updated_at, created_at, now())
 WHERE onboarded_at IS NULL;

-- SECURITY DEFINER so the client can mark its OWN row complete regardless of
-- the exact column-level RLS on users. Idempotent: only sets once.
CREATE OR REPLACE FUNCTION public.mark_onboarded()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.users
     SET onboarded_at = now()
   WHERE id = auth.uid()
     AND onboarded_at IS NULL;
$$;

GRANT EXECUTE ON FUNCTION public.mark_onboarded() TO authenticated;
