-- =============================================================
-- Migration 044: Restore enter_campaign mission progress tracking
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause:
--   Migration 026 (fix_enter_campaign_ambiguity) fixed the tickets_used
--   column/variable name clash but silently DROPPED the
--   increment_mission_progress call that existed in migration 010.
--   As a result, entering a campaign never advances the "Enter Campaign"
--   mission condition — it stays at 0/1 forever.
--
-- Fix: Re-add PERFORM public.increment_mission_progress wrapped in a
--      non-fatal BEGIN/EXCEPTION block (matching the pattern used in
--      claim_qr and spin_wheel).
-- =============================================================

CREATE OR REPLACE FUNCTION public.enter_campaign(
  p_user_id      uuid,
  p_campaign_id  uuid,
  p_tickets      integer
)
RETURNS TABLE (
  result            text,
  tickets_used      integer,
  tickets_remaining integer,
  total_entered     integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign       RECORD;
  v_already_in     integer := 0;
  v_wallet_tickets integer;
  v_debited        boolean;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_tickets <= 0 THEN
    RAISE EXCEPTION 'tickets_must_be_positive';
  END IF;

  -- Lock campaign row to prevent concurrent status changes during entry
  SELECT id, status, end_date, max_tickets_per_user
  INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'campaign_not_found'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.status <> 'active' THEN
    RETURN QUERY SELECT 'campaign_not_active'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  IF v_campaign.end_date <= now() THEN
    RETURN QUERY SELECT 'campaign_expired'::text,
                        NULL::integer, NULL::integer, NULL::integer;
    RETURN;
  END IF;

  -- Sum user's existing entries for this campaign.
  -- Use explicit alias `ce` to avoid ambiguity with RETURNS TABLE column `tickets_used`.
  SELECT COALESCE(SUM(ce.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce
  WHERE ce.campaign_id = p_campaign_id
    AND ce.user_id     = p_user_id;

  IF (v_already_in + p_tickets) > v_campaign.max_tickets_per_user THEN
    RETURN QUERY SELECT 'ticket_cap_exceeded'::text,
                        NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  -- Debit tickets from wallet (acquires wallet row lock)
  v_debited := public._debit_wallet(p_user_id, 'tickets', p_tickets);

  IF NOT v_debited THEN
    RETURN QUERY SELECT 'insufficient_tickets'::text,
                        NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  -- Record the entry
  INSERT INTO public.campaign_entries (campaign_id, user_id, tickets_used)
  VALUES (p_campaign_id, p_user_id, p_tickets);

  -- Read updated wallet balance
  SELECT w.tickets INTO v_wallet_tickets
  FROM public.wallet w
  WHERE w.user_id = p_user_id;

  -- Sum total entries for this user in this campaign (including this one)
  SELECT COALESCE(SUM(ce2.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce2
  WHERE ce2.campaign_id = p_campaign_id
    AND ce2.user_id     = p_user_id;

  -- Advance enter_campaign mission progress (non-fatal — must not block the entry)
  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'enter_campaign', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'entered'::text,
                      p_tickets::integer,
                      v_wallet_tickets::integer,
                      v_already_in::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) TO authenticated;
