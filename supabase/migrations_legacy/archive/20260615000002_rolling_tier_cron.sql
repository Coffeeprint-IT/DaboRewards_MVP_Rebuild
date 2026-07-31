-- ============================================================================
--  Daily recompute of rolling 90-day tiers (companion to ...0001).
--
--  A rolling window means a user's tier can change with the passage of time
--  (old scans aging past 90 days), not just on new scans. The claim_history
--  trigger handles instant UPGRADES on a fresh scan; this daily job handles the
--  gradual DOWNGRADES as stamps age out — recomputing qualifying_stamps + tier
--  for everyone. Runs 18:00 UTC = 02:00 MYT (quiet hours).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Recreate the schedule idempotently.
DO $$
BEGIN
  PERFORM cron.unschedule('recompute_rolling_tiers');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'recompute_rolling_tiers',
  '0 18 * * *',
  $job$
    UPDATE public.users u
       SET qualifying_stamps = q.s,
           tier              = public.get_tier_for_stamps(q.s)
    FROM (SELECT id, public.get_qualifying_stamps(id, 90) AS s FROM public.users) q
    WHERE u.id = q.id
      AND (u.qualifying_stamps IS DISTINCT FROM q.s
           OR u.tier IS DISTINCT FROM public.get_tier_for_stamps(q.s));
  $job$
);
