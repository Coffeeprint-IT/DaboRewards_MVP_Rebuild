-- =============================================================
-- Migration: Mission Action Types Registry — Phase 1
--
-- 1. Create mission_action_types registry table + seed 5 existing types
-- 2. RLS on mission_action_types
-- 3. Drop hardcoded CHECK constraints on missions.action_type
--    and mission_conditions.action_type
-- 4. Add FK references to mission_action_types (replaces CHECKs)
-- =============================================================


-- =============================================================
-- 1. mission_action_types registry
-- =============================================================
CREATE TABLE IF NOT EXISTS public.mission_action_types (
  slug        text        PRIMARY KEY,
  label       text        NOT NULL,
  description text,
  is_active   boolean     NOT NULL DEFAULT TRUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Seed the 5 existing action types
INSERT INTO public.mission_action_types (slug, label, description)
VALUES
  ('scan_qr',        'Scan QR Code',   'User scans a merchant or venue QR code'),
  ('spin_wheel',     'Spin Wheel',     'User spins the lucky wheel'),
  ('refer_user',     'Refer a Friend', 'User successfully refers a new user who signs up'),
  ('enter_campaign', 'Enter Campaign', 'User enters any active reward campaign'),
  ('partner_visit',  'Partner Visit',  'User visits and checks in at a partner outlet')
ON CONFLICT (slug) DO NOTHING;


-- =============================================================
-- 2. RLS on mission_action_types
-- =============================================================
ALTER TABLE public.mission_action_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mat_select_all  ON public.mission_action_types;
DROP POLICY IF EXISTS mat_admin_write ON public.mission_action_types;

-- All authenticated users can read (needed by admin dropdowns + consumer label lookups)
CREATE POLICY mat_select_all ON public.mission_action_types
  FOR SELECT TO authenticated USING (TRUE);

-- Only admins can insert / update / delete
CREATE POLICY mat_admin_write ON public.mission_action_types
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());


-- =============================================================
-- 3. Drop hardcoded CHECK constraints on action_type columns
--    (replaces them with FK-based enforcement in step 4)
-- =============================================================
DO $$
DECLARE
  rec RECORD;
BEGIN
  -- Drop any CHECK constraint that mentions 'action_type' on missions
  FOR rec IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.missions'::regclass
      AND contype  = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%action_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.missions DROP CONSTRAINT IF EXISTS %I', rec.conname);
  END LOOP;

  -- Drop any CHECK constraint that mentions 'action_type' on mission_conditions
  FOR rec IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.mission_conditions'::regclass
      AND contype  = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%action_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.mission_conditions DROP CONSTRAINT IF EXISTS %I', rec.conname);
  END LOOP;
END $$;


-- =============================================================
-- 4. Add FK references to mission_action_types
--    Invalid action_types will now be caught at insert/update time
--    instead of by a hardcoded CHECK list.
-- =============================================================
ALTER TABLE public.missions
  DROP CONSTRAINT IF EXISTS missions_action_type_fk;
ALTER TABLE public.missions
  ADD CONSTRAINT missions_action_type_fk
  FOREIGN KEY (action_type) REFERENCES public.mission_action_types(slug);

ALTER TABLE public.mission_conditions
  DROP CONSTRAINT IF EXISTS mission_conditions_action_type_fk;
ALTER TABLE public.mission_conditions
  ADD CONSTRAINT mission_conditions_action_type_fk
  FOREIGN KEY (action_type) REFERENCES public.mission_action_types(slug);
