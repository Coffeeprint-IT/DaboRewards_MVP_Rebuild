-- Migration: 20260605000001_seed_system_config
-- Ensures all required system_config keys exist.
-- Safe to run on existing databases — ON CONFLICT DO NOTHING skips rows already present.

INSERT INTO public.system_config (key, value, description) VALUES
  ('qr_sequence_current',
   '0',
   'Monotonic counter — last allocated QR serial number. Never reset this in production.'),

  ('edge_function_base_url',
   'https://urmrxljwrswhenuoqolt.supabase.co/functions/v1',
   'Base URL for Edge Functions. Replace <project-ref> with your Supabase project ref. No trailing slash.'),

  ('service_role_key',
   'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVybXJ4bGp3cnN3aGVudW9xb2x0Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MDU5MjkzNiwiZXhwIjoyMDk2MTY4OTM2fQ.KEPl4fpUz6g8FrvvB_TsFUo5fmDMrUWq7W8KWBhRTHc',
   'Service role key for pg_net → Edge Function calls. Set this after deploy via Supabase dashboard.'),

  ('qr_base_url',
   'https://app.daborewards.com',
   'Base URL encoded in QR sticker images.'),

  ('daily_streak_rewards',
   '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}',
   'JSON map: day_N → tokens awarded on that day of the 7-day streak cycle.'),

  ('pin_max_attempts',
   '5',
   'Failed PIN attempts before lockout'),

  ('pin_lockout_minutes',
   '15',
   'Lockout duration in minutes')

ON CONFLICT (key) DO NOTHING;
