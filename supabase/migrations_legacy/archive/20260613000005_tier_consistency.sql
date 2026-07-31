-- ============================================================================
--  Tier consistency: make tier + multiplier always reflect live stamps.
--
--  Bug: get_tier_multiplier and the admin dashboard read the STORED users.tier
--  column. That column is only resynced when wallet.stamps changes (trigger from
--  …0004) or on claim. When an admin edits the thresholds in Tier Management
--  (the `tiers` table), existing users' stored tier is NOT recomputed, so:
--    • admin shows the wrong tier (e.g. 38 stamps → "Elite")
--    • get_tier_multiplier returns the wrong multiplier on scan
--  The consumer app recomputes tier live from the tiers table, so it stayed
--  correct — hence the mismatch.
--
--  Fix:
--   1. get_tier_multiplier derives the tier LIVE from users.total_stamps (never
--      trusts the possibly-stale users.tier).
--   2. A statement-level trigger on `tiers` resyncs every user's stored tier
--      whenever the thresholds change, so the admin display stays correct too.
--   3. One-time resync of all users now.
-- ============================================================================

-- 1. Multiplier from live stamps -------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT t.token_multiplier
       FROM public.tiers t
       JOIN public.users u ON u.id = p_user_id
      WHERE t.min_stamps <= u.total_stamps
      ORDER BY t.min_stamps DESC
      LIMIT 1),
    1.0);
$function$;

-- 2. Resync stored users.tier whenever the tier thresholds change ----------------
CREATE OR REPLACE FUNCTION public._resync_tiers_on_config_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.users u
     SET tier = public.get_tier_for_stamps(u.total_stamps)
   WHERE u.tier IS DISTINCT FROM public.get_tier_for_stamps(u.total_stamps);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_resync_tiers_on_config ON public.tiers;
CREATE TRIGGER trg_resync_tiers_on_config
  AFTER INSERT OR UPDATE OR DELETE ON public.tiers
  FOR EACH STATEMENT
  EXECUTE FUNCTION public._resync_tiers_on_config_change();

-- 3. One-time resync of every user from their current stamps ---------------------
UPDATE public.users u
   SET tier = public.get_tier_for_stamps(u.total_stamps)
 WHERE u.tier IS DISTINCT FROM public.get_tier_for_stamps(u.total_stamps);
