-- ============================================================================
--  admin_simulate_scans — QA/support helper to set a user's tier without
--  physically scanning N times.
--
--  Tier is driven by the rolling 90-day SCAN ledger (claim_history), so admin
--  wallet top-ups don't move it (by design — "QR scans only"). This function
--  seeds N real scan-ledger rows dated now() AND bumps lifetime stamps to match
--  (mirroring real scans), so qualifying_stamps + tier + multiplier update
--  faithfully through the normal path. is_admin() guarded. Does NOT credit
--  tokens — tier testing only; do one real scan to verify token payout.
--
--  To reset a test user back to zero, use the existing "Reset user" action
--  (admin_reset_user) which clears claim_history + wallet.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_simulate_scans(p_user_id uuid, p_count integer)
 RETURNS TABLE(qualifying_stamps integer, tier text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_qr uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;
  IF p_count IS NULL OR p_count < 1 OR p_count > 500 THEN
    RAISE EXCEPTION 'count_out_of_range';   -- sanity cap
  END IF;

  SELECT id INTO v_qr FROM public.qr_master LIMIT 1;
  IF v_qr IS NULL THEN
    RAISE EXCEPTION 'no_qr_available';
  END IF;

  -- Seed the scan ledger (fires trg_recompute_tier_on_claim per row → tier).
  INSERT INTO public.claim_history (user_id, qr_id, stamps_earned, tokens_earned, claimed_at)
  SELECT p_user_id, v_qr, 1, 0, now() FROM generate_series(1, p_count);

  -- Mirror lifetime like a real scan would (fires the wallet trigger).
  UPDATE public.wallet SET stamps = stamps + p_count WHERE user_id = p_user_id;

  RETURN QUERY SELECT u.qualifying_stamps, u.tier FROM public.users u WHERE u.id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_simulate_scans(uuid, integer) TO authenticated;
