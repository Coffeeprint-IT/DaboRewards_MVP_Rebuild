-- =============================================================
-- Migration 037: get_tier_multiplier reads from tiers table
--
-- Replaces the old hardcoded CASE statement with a dynamic
-- lookup against public.tiers.token_multiplier so that admins
-- can change multipliers via the Tier Management panel without
-- needing a code or migration change.
-- =============================================================

CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT t.token_multiplier
     FROM public.users u
     JOIN public.tiers t ON t.slug = u.tier
     WHERE u.id = p_user_id),
    1.0
  );
$$;

REVOKE EXECUTE ON FUNCTION public.get_tier_multiplier(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_tier_multiplier(uuid) TO authenticated;
