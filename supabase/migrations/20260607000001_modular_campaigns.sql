-- =============================================================
-- Migration: Modular Campaigns — Phase 2 & 3
--
-- 1. Create campaign_types registry table + seed 'raffle'
-- 2. Add campaign_type column to campaigns (FK → campaign_types)
-- 3. RLS on campaign_types
-- 4. Refactor enter_campaign into a dispatcher
-- 5. Extract _enter_campaign_raffle as the private raffle mechanic
-- =============================================================


-- =============================================================
-- 1. campaign_types registry
-- =============================================================
CREATE TABLE IF NOT EXISTS public.campaign_types (
  slug            text        PRIMARY KEY,
  label           text        NOT NULL,
  entry_currency  text        NOT NULL DEFAULT 'tickets',
  mechanic_config jsonb,
  is_active       boolean     NOT NULL DEFAULT TRUE,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Seed the only mechanic that exists today
INSERT INTO public.campaign_types (slug, label, entry_currency)
VALUES ('raffle', 'Ticket Raffle', 'tickets')
ON CONFLICT (slug) DO NOTHING;


-- =============================================================
-- 2. Add campaign_type column to campaigns
-- =============================================================
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS campaign_type text NOT NULL DEFAULT 'raffle'
    REFERENCES public.campaign_types(slug);


-- =============================================================
-- 3. RLS on campaign_types
-- =============================================================
ALTER TABLE public.campaign_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ct_select_all   ON public.campaign_types;
DROP POLICY IF EXISTS ct_admin_write  ON public.campaign_types;

-- Authenticated users can read (needed by admin UI dropdowns + consumer)
CREATE POLICY ct_select_all ON public.campaign_types
  FOR SELECT TO authenticated USING (TRUE);

-- Only admins can insert / update / delete
CREATE POLICY ct_admin_write ON public.campaign_types
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());


-- =============================================================
-- 4. Private raffle mechanic
--    Extracted from original enter_campaign — logic unchanged.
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
  -- Sum user's existing entries for this campaign
  SELECT COALESCE(SUM(tickets_used), 0) INTO v_already_in
  FROM public.campaign_entries
  WHERE campaign_id = p_campaign_id
    AND user_id     = p_user_id;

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
  SELECT tickets INTO v_wallet_tickets
  FROM public.wallet
  WHERE user_id = p_user_id;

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


-- =============================================================
-- 5. enter_campaign dispatcher
--    Owns shared guards (auth, status, expiry) then routes to
--    the appropriate mechanic function by campaign_type.
-- =============================================================
CREATE OR REPLACE FUNCTION public.enter_campaign(
  p_user_id     uuid,
  p_campaign_id uuid,
  p_tickets     integer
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
  v_campaign RECORD;
BEGIN
  -- Auth guard
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  IF p_tickets <= 0 THEN
    RAISE EXCEPTION 'tickets_must_be_positive';
  END IF;

  -- Lock campaign row (prevents concurrent status changes during entry)
  SELECT id, status, end_date, max_tickets_per_user, campaign_type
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

  -- ── Dispatch by campaign_type ────────────────────────────────
  IF v_campaign.campaign_type = 'raffle' THEN
    RETURN QUERY
      SELECT * FROM public._enter_campaign_raffle(
        p_user_id, p_campaign_id, p_tickets, v_campaign
      );

  -- Future mechanics slot in here:
  -- ELSIF v_campaign.campaign_type = 'leaderboard' THEN
  --   RETURN QUERY SELECT * FROM public._enter_campaign_leaderboard(...);
  -- ELSIF v_campaign.campaign_type = 'stamp_card' THEN
  --   RETURN QUERY SELECT * FROM public._enter_campaign_stamp(...);
  -- ELSIF v_campaign.campaign_type = 'flash_deal' THEN
  --   RETURN QUERY SELECT * FROM public._enter_campaign_flash_deal(...);

  ELSE
    RETURN QUERY SELECT 'unsupported_campaign_type'::text,
                        NULL::integer, NULL::integer, NULL::integer;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.enter_campaign(uuid, uuid, integer) TO authenticated;
