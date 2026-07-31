-- =============================================================
-- Fix: Check-In ("partner_visit") failed because the analytics
-- event_type CHECK constraint did not include 'partner_visit'.
-- record_partner_visit (migration 20260607000006) inserts that
-- event_type, so the INSERT violated the constraint and the RPC
-- threw → UI showed "Check-in failed."
-- Fix: extend the allowed set (additive; no existing rows affected).
-- =============================================================
ALTER TABLE public.analytics DROP CONSTRAINT IF EXISTS analytics_event_type_check;
ALTER TABLE public.analytics ADD CONSTRAINT analytics_event_type_check
  CHECK (event_type = ANY (ARRAY[
    'qr_claim','spin','mission_complete','campaign_entry','referral',
    'login','reward_redemption','daily_claim','partner_visit']));
