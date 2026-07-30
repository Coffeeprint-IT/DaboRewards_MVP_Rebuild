-- =============================================================
-- Migration 004: Seed data
-- system_config defaults and spin_segments defaults.
-- ON CONFLICT DO NOTHING — safe to re-run.
-- =============================================================

-- =============================================================
-- system_config — runtime constants read by RPCs
-- =============================================================
INSERT INTO public.system_config (key, value, description) VALUES
  ('pin_max_attempts',    '5',  'Failed PIN attempts before lockout'),
  ('pin_lockout_minutes', '15', 'Lockout duration in minutes')
ON CONFLICT (key) DO NOTHING;

-- =============================================================
-- spin_segments — default wheel configuration
-- Total weight = 100 (30+20+10+25+10+5). Adjust weights via admin UI.
-- =============================================================
INSERT INTO public.spin_segments (label, reward_type, reward_amount, weight, is_active) VALUES
  ('50 Points',  'points',  50,  30, TRUE),
  ('100 Points', 'points',  100, 20, TRUE),
  ('200 Points', 'points',  200, 10, TRUE),
  ('1 Token',    'tokens',  1,   25, TRUE),
  ('2 Tokens',   'tokens',  2,   10, TRUE),
  ('1 Ticket',   'tickets', 1,    5, TRUE);
