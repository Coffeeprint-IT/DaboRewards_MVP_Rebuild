-- =============================================================
-- Migration 032: Fix analytics.event_type CHECK constraint
-- =============================================================
-- Problem: redeem_reward RPC inserts 'reward_redeem' into analytics,
--          but the CHECK constraint only allows 6 event types and excludes it.
--          The INSERT is wrapped in EXCEPTION so it silently fails — data loss.
-- Fix:     Drop + recreate the constraint to include 'reward_redeem'.
-- =============================================================

ALTER TABLE public.analytics
  DROP CONSTRAINT IF EXISTS analytics_event_type_check;

ALTER TABLE public.analytics
  ADD CONSTRAINT analytics_event_type_check
    CHECK (event_type IN (
      'qr_claim',
      'spin',
      'mission_complete',
      'campaign_entry',
      'referral',
      'login',
      'reward_redeem'
    ));
