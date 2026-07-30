-- =============================================================
-- Migration 070: consumer-readable referral reward summary
-- =============================================================
-- The referral_config table is admin-only (RLS), so the consumer app cannot
-- read it to show the current "Refer & Earn" amounts. This SECURITY DEFINER
-- function exposes ONLY the referrer-facing reward (what the inviter earns) +
-- the enabled flag, so Home/Account CTAs reflect admin changes without code.
-- =============================================================

CREATE OR REPLACE FUNCTION public.get_referral_rewards()
RETURNS TABLE (
  enabled boolean,
  points  integer,
  tokens  integer,
  tickets integer,
  stamps  integer
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT enabled, referrer_points, referrer_tokens, referrer_tickets, referrer_stamps
  FROM public.referral_config
  WHERE id = 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_referral_rewards() TO authenticated;
