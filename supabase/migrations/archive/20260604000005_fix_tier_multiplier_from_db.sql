-- =============================================================
-- Migration: Fix get_tier_multiplier to read from tiers table
-- Root cause:
--   get_tier_multiplier uses a hardcoded CASE statement with fixed
--   values (scout=1.2, captain=1.5, elite=2.0) instead of reading
--   token_multiplier from the public.tiers table.
--   This means any changes made via the admin Tier Management page
--   have no effect on actual token earnings during QR scans.
--
-- Fix: Rewrite to JOIN users → tiers on slug match, returning the
--      live token_multiplier value from the database.
-- =============================================================

CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(t.token_multiplier, 1.0)
  FROM public.users u
  LEFT JOIN public.tiers t ON t.slug = u.tier
  WHERE u.id = p_user_id;
$$;

GRANT  EXECUTE ON FUNCTION public.get_tier_multiplier(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_tier_multiplier(uuid) FROM PUBLIC;
