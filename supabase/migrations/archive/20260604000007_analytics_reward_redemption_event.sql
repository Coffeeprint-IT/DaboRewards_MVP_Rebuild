-- Add 'reward_redemption' to analytics event_type CHECK constraint
-- The redeem_reward RPC already inserts this event type but it was silently
-- swallowed because it was missing from the constraint.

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
    'reward_redemption',
    'daily_claim'
  ));
