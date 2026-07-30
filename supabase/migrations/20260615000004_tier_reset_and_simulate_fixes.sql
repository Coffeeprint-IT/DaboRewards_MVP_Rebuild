-- ============================================================================
--  Fix rolling-tier consistency on resets/deletes + allow negative simulate.
--
--  Bugs:
--   1. claim_history recompute fired only on INSERT, so DELETING scan rows
--      (resets, or simulate-remove) left users.qualifying_stamps STALE — admin
--      showed 90/90d + Rookie while consumer showed Elite.
--   2. admin_reset_wallet / admin_reset_user set tier=rookie + total_stamps=0
--      but never cleared qualifying_stamps, and reset_wallet didn't clear the
--      scan ledger — so the rolling tier rebounded.
--   3. admin_simulate_scans could only ADD, so QA couldn't move a user DOWN a
--      tier without a full reset.
-- ============================================================================

-- 1. Recompute on INSERT *and* DELETE (use OLD on delete) -----------------------
CREATE OR REPLACE FUNCTION public._recompute_tier_on_claim()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public._recompute_user_tier(COALESCE(NEW.user_id, OLD.user_id));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_recompute_tier_on_claim ON public.claim_history;
CREATE TRIGGER trg_recompute_tier_on_claim
  AFTER INSERT OR DELETE ON public.claim_history
  FOR EACH ROW
  EXECUTE FUNCTION public._recompute_tier_on_claim();

-- 2a. reset_wallet → full loyalty reset (balances + scan ledger + tier) ----------
CREATE OR REPLACE FUNCTION public.admin_reset_wallet(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;

  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 0, stamps = 0
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_not_found for user %', p_user_id; END IF;

  -- Clear the rolling scan ledger so the 90-day tier truly resets (won't rebound).
  DELETE FROM public.claim_history WHERE user_id = p_user_id;

  UPDATE public.users
  SET total_stamps = 0, qualifying_stamps = 0, current_stamp_progress = 0, tier = 'rookie'
  WHERE id = p_user_id;
END;
$$;

-- 2b. reset_user → also zero qualifying_stamps (claim_history already deleted) ----
CREATE OR REPLACE FUNCTION public.admin_reset_user(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'user_not_found: %', p_user_id;
  END IF;

  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 1, stamps = 0
  WHERE user_id = p_user_id;

  UPDATE public.users
  SET total_stamps = 0, qualifying_stamps = 0, current_stamp_progress = 0, tier = 'rookie'
  WHERE id = p_user_id;

  UPDATE public.reward_catalog rc
  SET stock_remaining = LEAST(rc.stock_total, rc.stock_remaining + agg.cnt)
  FROM (
    SELECT reward_id, COUNT(*)::int AS cnt
    FROM public.reward_redemptions
    WHERE user_id = p_user_id AND status = 'active'
    GROUP BY reward_id
  ) agg
  WHERE rc.id = agg.reward_id;

  DELETE FROM public.reward_redemptions         WHERE user_id = p_user_id;
  DELETE FROM public.campaign_entries           WHERE user_id = p_user_id;
  DELETE FROM public.spin_history               WHERE user_id = p_user_id;
  DELETE FROM public.claim_history              WHERE user_id = p_user_id;
  DELETE FROM public.mission_progress           WHERE user_id = p_user_id;
  DELETE FROM public.mission_condition_progress WHERE user_id = p_user_id;
  DELETE FROM public.daily_streaks              WHERE user_id = p_user_id;
  DELETE FROM public.scan_history               WHERE user_id = p_user_id;
  DELETE FROM public.analytics                  WHERE user_id = p_user_id;
  DELETE FROM public.referrals
    WHERE referrer_id = p_user_id OR referred_user_id = p_user_id;

  UPDATE public.qr_security qs
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = NULL
  FROM public.qr_master qm
  WHERE qm.code = qs.qr_code AND qm.used_by = p_user_id;

  UPDATE public.qr_master
  SET is_used = FALSE, used_by = NULL, used_at = NULL
  WHERE used_by = p_user_id;
END;
$$;

-- 3. simulate scans: positive = add, negative = remove most-recent -------------
CREATE OR REPLACE FUNCTION public.admin_simulate_scans(p_user_id uuid, p_count integer)
 RETURNS TABLE(qualifying_stamps integer, tier text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_qr uuid;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_required'; END IF;
  IF p_count IS NULL OR p_count = 0 OR abs(p_count) > 500 THEN
    RAISE EXCEPTION 'count_out_of_range';
  END IF;

  IF p_count > 0 THEN
    SELECT id INTO v_qr FROM public.qr_master LIMIT 1;
    IF v_qr IS NULL THEN RAISE EXCEPTION 'no_qr_available'; END IF;
    INSERT INTO public.claim_history (user_id, qr_id, stamps_earned, tokens_earned, claimed_at)
    SELECT p_user_id, v_qr, 1, 0, now() FROM generate_series(1, p_count);
    UPDATE public.wallet SET stamps = stamps + p_count WHERE user_id = p_user_id;
  ELSE
    -- remove the |p_count| most-recent scan rows
    DELETE FROM public.claim_history
    WHERE id IN (
      SELECT id FROM public.claim_history
      WHERE user_id = p_user_id
      ORDER BY claimed_at DESC
      LIMIT (-p_count)
    );
    UPDATE public.wallet SET stamps = GREATEST(0, stamps + p_count) WHERE user_id = p_user_id;
  END IF;

  -- triggers already recomputed; ensure final state is fresh
  PERFORM public._recompute_user_tier(p_user_id);
  RETURN QUERY SELECT u.qualifying_stamps, u.tier FROM public.users u WHERE u.id = p_user_id;
END;
$$;

-- 4. One-time heal: resync everyone's qualifying_stamps from the live ledger -----
UPDATE public.users u
   SET qualifying_stamps = public.get_qualifying_stamps(u.id, 90),
       tier              = public.get_tier_for_stamps(public.get_qualifying_stamps(u.id, 90));
