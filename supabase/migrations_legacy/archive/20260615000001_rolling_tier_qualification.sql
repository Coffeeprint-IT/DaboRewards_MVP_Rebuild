-- ============================================================================
--  Rolling 90-day tier qualification.
--
--  Problem: tier was based on LIFETIME stamps with no decay, so every active
--  user reaches Elite and stays there forever — the tier (and its 3x token
--  multiplier) loses all meaning and cost-control.
--
--  New model (chosen): tier + multiplier are driven by QUALIFYING stamps =
--  QR scans (claim_history) in a rolling trailing window (90 days). Lifetime
--  stamps (wallet.stamps / users.total_stamps) are kept untouched for the
--  "all-time" stat. As recent scans age past 90 days the qualifying count
--  falls and the user drifts DOWN one tier at a time (soft landing) — never a
--  hard wipe to Rookie.
--
--  Mechanics:
--   • users.qualifying_stamps holds the rolling 90-day count (drives tier).
--   • AFTER INSERT on claim_history recomputes the scanner's tier instantly
--     (immediate upgrades on a fresh scan).
--   • A daily pg_cron job recomputes everyone so stamps aging out trigger the
--     gradual downgrades (see companion ...0002 migration for the cron job).
--   • get_tier_multiplier reads qualifying_stamps (recent activity).
--   • Stamp source is QR scans only — admin/mission/signup stamp credits affect
--     lifetime but NOT tier (tier reflects real merchant visits).
-- ============================================================================

-- 1. Rolling qualifying-stamp column (drives tier + multiplier) -----------------
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS qualifying_stamps integer NOT NULL DEFAULT 0;

-- 2. Rolling count from the QR-scan ledger -------------------------------------
CREATE OR REPLACE FUNCTION public.get_qualifying_stamps(p_user_id uuid, p_days integer DEFAULT 90)
 RETURNS integer
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT COALESCE(SUM(ch.stamps_earned), 0)::int
  FROM public.claim_history ch
  WHERE ch.user_id = p_user_id
    AND ch.claimed_at >= now() - make_interval(days => p_days);
$$;

-- 3. Recompute one user's qualifying stamps + tier -----------------------------
CREATE OR REPLACE FUNCTION public._recompute_user_tier(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE q integer;
BEGIN
  q := public.get_qualifying_stamps(p_user_id, 90);
  UPDATE public.users
     SET qualifying_stamps = q,
         tier              = public.get_tier_for_stamps(q)
   WHERE id = p_user_id
     AND (qualifying_stamps IS DISTINCT FROM q
          OR tier IS DISTINCT FROM public.get_tier_for_stamps(q));
END;
$$;

-- 4. Multiplier now derives from recent activity (qualifying_stamps) ------------
CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
 RETURNS numeric
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT t.token_multiplier
       FROM public.tiers t
       JOIN public.users u ON u.id = p_user_id
      WHERE t.min_stamps <= u.qualifying_stamps
      ORDER BY t.min_stamps DESC
      LIMIT 1),
    1.0);
$$;

-- 5. Instant recompute when a QR scan is logged --------------------------------
CREATE OR REPLACE FUNCTION public._recompute_tier_on_claim()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public._recompute_user_tier(NEW.user_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_recompute_tier_on_claim ON public.claim_history;
CREATE TRIGGER trg_recompute_tier_on_claim
  AFTER INSERT ON public.claim_history
  FOR EACH ROW
  EXECUTE FUNCTION public._recompute_tier_on_claim();

-- 6. Wallet stamp trigger: keep the LIFETIME mirror only (tier no longer from it)
CREATE OR REPLACE FUNCTION public._sync_tier_on_stamp_change()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stamps IS DISTINCT FROM OLD.stamps THEN
    -- Lifetime mirror only. Tier is driven by qualifying_stamps (rolling 90d),
    -- recomputed on scan (claim_history trigger) and by the daily cron job.
    UPDATE public.users SET total_stamps = NEW.stamps WHERE id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

-- 7. Tier-config edits resync everyone from qualifying stamps -------------------
CREATE OR REPLACE FUNCTION public._resync_tiers_on_config_change()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.users u
     SET qualifying_stamps = q.s,
         tier              = public.get_tier_for_stamps(q.s)
  FROM (SELECT id, public.get_qualifying_stamps(id, 90) AS s FROM public.users) q
  WHERE u.id = q.id
    AND (u.qualifying_stamps IS DISTINCT FROM q.s
         OR u.tier IS DISTINCT FROM public.get_tier_for_stamps(q.s));
  RETURN NULL;
END;
$$;

-- 8. One-time backfill: set qualifying_stamps + tier from the scan ledger -------
UPDATE public.users u
   SET qualifying_stamps = q.s,
       tier              = public.get_tier_for_stamps(q.s)
FROM (SELECT id, public.get_qualifying_stamps(id, 90) AS s FROM public.users) q
WHERE u.id = q.id;
