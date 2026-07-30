-- =============================================================
-- Migration 010: Campaign RPCs
--
--   enter_campaign        auth — spend tickets to enter a raffle
--   draw_campaign_winner  admin — weighted random winner selection
-- =============================================================


-- =============================================================
-- enter_campaign
-- Atomically deducts tickets from the user's wallet and records
-- the campaign entry.  Enforces max_tickets_per_user per campaign.
--
-- Lock order (prevents deadlocks with concurrent enters):
--   1. campaigns  (SELECT FOR UPDATE)
--   2. wallet     (via _debit_wallet → SELECT FOR UPDATE)
--
-- Returns one row:
--   result             'entered' | 'campaign_not_active' | 'campaign_not_found'
--                      | 'campaign_expired' | 'ticket_cap_exceeded'
--                      | 'insufficient_tickets'
--   tickets_used       number of tickets entered this call
--   tickets_remaining  wallet.tickets balance after deduction
--   total_entered      user's cumulative entries in this campaign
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

  -- Sum user's existing entries for this campaign
  SELECT COALESCE(SUM(tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries
  WHERE campaign_id = p_campaign_id
    AND user_id     = p_user_id;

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
  SELECT tickets INTO v_wallet_tickets
  FROM public.wallet
  WHERE user_id = p_user_id;

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'campaign_entry',
    p_user_id,
    jsonb_build_object(
      'campaign_id',  p_campaign_id,
      'tickets_used', p_tickets,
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

REVOKE EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) TO authenticated;


-- =============================================================
-- draw_campaign_winner
-- Admin-only. Selects a winner via weighted random draw proportional
-- to each user's total ticket count in the campaign.
--
-- Algorithm:
--   1. Aggregate each user's total ticket count.
--   2. Assign cumulative weights (sorted by user_id for determinism).
--   3. Generate random in [0, grand_total).
--   4. First user whose cumulative weight exceeds the random value wins.
--   5. Update campaign (winner + status = 'completed').
--   6. Decrement prize stock.
--
-- Returns:
--   result          'winner_drawn' | 'no_entries' | 'already_drawn'
--                   | 'campaign_not_found'
--   winner_user_id  UUID of the winner (NULL on failure)
-- =============================================================
CREATE OR REPLACE FUNCTION public.draw_campaign_winner(p_campaign_id uuid)
RETURNS TABLE (result text, winner_user_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign    RECORD;
  v_grand_total bigint := 0;
  v_random      bigint;
  v_winner_id   uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Lock campaign to prevent concurrent draws
  SELECT id, status, prize_id INTO v_campaign
  FROM public.campaigns
  WHERE id = p_campaign_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'campaign_not_found'::text, NULL::uuid;
    RETURN;
  END IF;

  IF v_campaign.status = 'completed' THEN
    RETURN QUERY SELECT 'already_drawn'::text, NULL::uuid;
    RETURN;
  END IF;

  -- Total ticket pool
  SELECT COALESCE(SUM(tickets_used), 0) INTO v_grand_total
  FROM public.campaign_entries
  WHERE campaign_id = p_campaign_id;

  IF v_grand_total = 0 THEN
    RETURN QUERY SELECT 'no_entries'::text, NULL::uuid;
    RETURN;
  END IF;

  -- Weighted random pick: random in [0, grand_total)
  v_random := floor(random() * v_grand_total)::bigint;

  -- Walk cumulative weights; first user whose running total exceeds
  -- v_random is the winner.
  SELECT user_id INTO v_winner_id
  FROM (
    SELECT
      user_id,
      SUM(tickets_used) OVER (ORDER BY user_id ROWS UNBOUNDED PRECEDING) AS cum_weight
    FROM (
      SELECT user_id, SUM(tickets_used) AS tickets_used
      FROM public.campaign_entries
      WHERE campaign_id = p_campaign_id
      GROUP BY user_id
    ) agg
  ) ranked
  WHERE cum_weight > v_random
  ORDER BY cum_weight
  LIMIT 1;

  -- Mark campaign complete with winner
  UPDATE public.campaigns
  SET
    winner_user_id = v_winner_id,
    status         = 'completed'
  WHERE id = p_campaign_id;

  -- Decrement prize stock
  UPDATE public.prizes
  SET stock_remaining = GREATEST(stock_remaining - 1, 0)
  WHERE id = v_campaign.prize_id;

  -- Log analytics
  INSERT INTO public.analytics (event_type, user_id, metadata)
  VALUES (
    'campaign_entry',      -- closest available; metadata identifies draw
    auth.uid(),
    jsonb_build_object(
      'admin_action',   'draw_winner',
      'campaign_id',    p_campaign_id,
      'winner_user_id', v_winner_id,
      'total_tickets',  v_grand_total
    )
  );

  RETURN QUERY SELECT 'winner_drawn'::text, v_winner_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.draw_campaign_winner(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.draw_campaign_winner(uuid) TO authenticated;
