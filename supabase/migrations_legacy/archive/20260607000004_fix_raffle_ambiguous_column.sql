-- =============================================================
-- Migration: Fix "column reference tickets_used is ambiguous"
--
-- _enter_campaign_raffle has a RETURNS TABLE column called
-- tickets_used AND selects tickets_used from campaign_entries.
-- Postgres can't resolve which one the SUM refers to.
-- Fix: alias campaign_entries as ce and qualify all columns.
-- =============================================================

CREATE OR REPLACE FUNCTION public._enter_campaign_raffle(
  p_user_id     uuid,
  p_campaign_id uuid,
  p_tickets     integer,
  p_campaign    RECORD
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
  v_already_in     integer := 0;
  v_wallet_tickets integer;
  v_debited        boolean;
BEGIN
  -- Sum user's existing entries for this campaign (alias avoids ambiguity with RETURNS TABLE column)
  SELECT COALESCE(SUM(ce.tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries ce
  WHERE ce.campaign_id = p_campaign_id
    AND ce.user_id     = p_user_id;

  IF (v_already_in + p_tickets) > p_campaign.max_tickets_per_user THEN
    RETURN QUERY SELECT 'ticket_cap_exceeded'::text,
                        NULL::integer, NULL::integer, v_already_in::integer;
    RETURN;
  END IF;

  -- Debit tickets from wallet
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

  -- Analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'campaign_entry',
    p_user_id,
    jsonb_build_object(
      'campaign_id',   p_campaign_id,
      'campaign_type', 'raffle',
      'tickets_used',  p_tickets,
      'total_entered', v_already_in + p_tickets
    )
  );

  -- Advance enter_campaign mission progress
  PERFORM public.increment_mission_progress(p_user_id, 'enter_campaign', NULL);

  RETURN QUERY SELECT
    'entered'::text,
    p_tickets,
    v_wallet_tickets,
    (v_already_in + p_tickets)::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._enter_campaign_raffle(uuid, uuid, integer, RECORD) FROM PUBLIC;
