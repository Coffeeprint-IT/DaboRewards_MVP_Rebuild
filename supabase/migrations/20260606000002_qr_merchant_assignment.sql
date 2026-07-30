-- ============================================================================
-- QR Merchant Assignment system (range-based)
-- ----------------------------------------------------------------------------
-- ADDITIVE ONLY. Does NOT alter the redemption engine (claim_qr) or any
-- existing column. The claim engine continues to read qr_merchant_mapping
-- unchanged; this migration just lets one admin action populate that table
-- for a whole range of codes, plus an audit row in qr_assignments.
--
-- Decisions (approved by product owner):
--   * Overlap with used / already-active codes -> REJECT WITH DETAILS.
--   * points/ticket reward config lives on qr_assignments only (not mapping).
--   * Core first; advanced reporting views are a later phase.
-- ============================================================================

-- ── 1. qr_master: numeric sequence + ops_status ─────────────────────────────
ALTER TABLE public.qr_master ADD COLUMN IF NOT EXISTS sequence integer;
ALTER TABLE public.qr_master ADD COLUMN IF NOT EXISTS ops_status text;

DO $$ BEGIN
  ALTER TABLE public.qr_master
    ADD CONSTRAINT qr_master_ops_status_check
    CHECK (ops_status IS NULL OR ops_status IN ('reserved','damaged'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill sequence from the canonical / legacy code formats.
UPDATE public.qr_master SET sequence =
  CASE
    WHEN code ~ '^DABO-[0-9]{4}-[0-9]{4}$'
      THEN substring(code from 6 for 4)::int * 10000 + substring(code from 11 for 4)::int
    WHEN code ~ '^DABO-[0-9]{6}$'
      THEN substring(code from 6 for 6)::int
  END
WHERE sequence IS NULL;

-- Keep sequence populated for all future inserts WITHOUT touching generation code.
CREATE OR REPLACE FUNCTION public.qr_master_set_sequence()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sequence IS NULL AND NEW.code IS NOT NULL THEN
    IF NEW.code ~ '^DABO-[0-9]{4}-[0-9]{4}$' THEN
      NEW.sequence := substring(NEW.code from 6 for 4)::int * 10000
                    + substring(NEW.code from 11 for 4)::int;
    ELSIF NEW.code ~ '^DABO-[0-9]{6}$' THEN
      NEW.sequence := substring(NEW.code from 6 for 6)::int;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_qr_master_set_sequence ON public.qr_master;
CREATE TRIGGER trg_qr_master_set_sequence
  BEFORE INSERT OR UPDATE ON public.qr_master
  FOR EACH ROW EXECUTE FUNCTION public.qr_master_set_sequence();

CREATE UNIQUE INDEX IF NOT EXISTS idx_qr_master_sequence
  ON public.qr_master(sequence) WHERE sequence IS NOT NULL;

-- ── 2. qr_assignments: the audit / range record (one row per admin action) ──
CREATE TABLE IF NOT EXISTS public.qr_assignments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id   uuid NOT NULL REFERENCES public.merchants(id),
  campaign_id   uuid REFERENCES public.campaigns(id),
  seq_start     integer NOT NULL,
  seq_end       integer NOT NULL,
  code_start    text NOT NULL,
  code_end      text NOT NULL,
  quantity      integer NOT NULL CHECK (quantity > 0),
  stamp_reward  integer NOT NULL DEFAULT 1 CHECK (stamp_reward = 1),
  token_reward  numeric NOT NULL DEFAULT 1 CHECK (token_reward >= 0),
  points_reward integer NOT NULL DEFAULT 0 CHECK (points_reward >= 0),
  ticket_reward integer NOT NULL DEFAULT 0 CHECK (ticket_reward >= 0),
  status        text NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','suspended','completed')),
  notes         text,
  assigned_by   uuid REFERENCES public.users(id),
  assigned_at   timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (seq_end >= seq_start)
);

CREATE INDEX IF NOT EXISTS idx_qr_assignments_merchant    ON public.qr_assignments(merchant_id);
CREATE INDEX IF NOT EXISTS idx_qr_assignments_campaign    ON public.qr_assignments(campaign_id);
CREATE INDEX IF NOT EXISTS idx_qr_assignments_assigned_at ON public.qr_assignments(assigned_at DESC);
CREATE INDEX IF NOT EXISTS idx_qr_assignments_status      ON public.qr_assignments(status);

ALTER TABLE public.qr_assignments ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY qr_assignments_admin_all ON public.qr_assignments
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 3. qr_merchant_mapping: link each per-code row back to its assignment ────
ALTER TABLE public.qr_merchant_mapping
  ADD COLUMN IF NOT EXISTS assignment_id uuid REFERENCES public.qr_assignments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_qr_merchant_mapping_assignment
  ON public.qr_merchant_mapping(assignment_id);

-- ── 3b. SQL helper: format a sequence into a DABO-XXXX-XXXX code ─────────────
CREATE OR REPLACE FUNCTION public.format_qr_code(p_seq integer)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT 'DABO-' || lpad((p_seq / 10000)::text, 4, '0')
                 || '-' || lpad((p_seq % 10000)::text, 4, '0');
$$;

-- ── 4. assign_qr_range(): one action -> audit row + per-code mappings ────────
-- Returns jsonb. On overlap/conflict it writes NOTHING and returns ok=false
-- with the conflicting details so the admin UI can explain exactly what blocked.
CREATE OR REPLACE FUNCTION public.assign_qr_range(
  p_merchant_id   uuid,
  p_seq_start     integer,
  p_seq_end       integer,
  p_token_reward  numeric DEFAULT 1,
  p_campaign_id   uuid    DEFAULT NULL,
  p_points_reward integer DEFAULT 0,
  p_ticket_reward integer DEFAULT 0,
  p_notes         text    DEFAULT NULL,
  p_status        text    DEFAULT 'active',
  p_admin_id      uuid    DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quantity        integer;
  v_existing_count  integer;
  v_used_count      integer;
  v_active_count    integer;
  v_used_samples    text[];
  v_active_samples  text[];
  v_assignment_id   uuid;
  v_mapping_status  text;
  v_assigned        integer;
  v_admin           uuid := COALESCE(p_admin_id, auth.uid());
BEGIN
  -- Authorization
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_authorized');
  END IF;

  -- Basic validation
  IF p_seq_start IS NULL OR p_seq_end IS NULL OR p_seq_end < p_seq_start THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_range');
  END IF;
  IF p_status NOT IN ('active','suspended','completed') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_status');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.merchants WHERE id = p_merchant_id AND is_active) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'merchant_not_found_or_inactive');
  END IF;
  IF p_campaign_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.campaigns WHERE id = p_campaign_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'campaign_not_found');
  END IF;

  v_quantity := p_seq_end - p_seq_start + 1;

  -- All codes in the range must exist in inventory (no gaps / not over-range)
  SELECT count(*) INTO v_existing_count
  FROM public.qr_master
  WHERE sequence BETWEEN p_seq_start AND p_seq_end;

  IF v_existing_count < v_quantity THEN
    RETURN jsonb_build_object(
      'ok', false, 'reason', 'codes_missing_in_range',
      'requested', v_quantity, 'found', v_existing_count,
      'missing', v_quantity - v_existing_count);
  END IF;

  -- Conflict 1: already-redeemed codes in the range
  SELECT count(*), (array_agg(code ORDER BY sequence))[1:10]
    INTO v_used_count, v_used_samples
  FROM public.qr_master
  WHERE sequence BETWEEN p_seq_start AND p_seq_end AND is_used = true;

  -- Conflict 2: codes already ACTIVELY assigned (to any merchant)
  SELECT count(*), (array_agg(m.qr_code))[1:10]
    INTO v_active_count, v_active_samples
  FROM public.qr_merchant_mapping m
  JOIN public.qr_master q ON q.code = m.qr_code
  WHERE q.sequence BETWEEN p_seq_start AND p_seq_end
    AND m.status = 'active';

  IF COALESCE(v_used_count,0) > 0 OR COALESCE(v_active_count,0) > 0 THEN
    RETURN jsonb_build_object(
      'ok', false, 'reason', 'range_conflict',
      'used_count',          COALESCE(v_used_count,0),
      'used_samples',        COALESCE(v_used_samples, ARRAY[]::text[]),
      'already_assigned',    COALESCE(v_active_count,0),
      'assigned_samples',    COALESCE(v_active_samples, ARRAY[]::text[]));
  END IF;

  -- Clean range -> create the audit row
  v_mapping_status := CASE WHEN p_status = 'suspended' THEN 'inactive' ELSE 'active' END;

  INSERT INTO public.qr_assignments (
    merchant_id, campaign_id, seq_start, seq_end, code_start, code_end,
    quantity, stamp_reward, token_reward, points_reward, ticket_reward,
    status, notes, assigned_by)
  VALUES (
    p_merchant_id, p_campaign_id, p_seq_start, p_seq_end,
    public.format_qr_code(p_seq_start), public.format_qr_code(p_seq_end),
    v_quantity, 1, COALESCE(p_token_reward,1), COALESCE(p_points_reward,0),
    COALESCE(p_ticket_reward,0), p_status, p_notes, v_admin)
  RETURNING id INTO v_assignment_id;

  -- Populate the engine-facing per-code mappings (set-based, one statement).
  -- Any pre-existing INACTIVE mapping is safely reassigned (active ones were
  -- already rejected above, so DO UPDATE here only touches inactive rows).
  INSERT INTO public.qr_merchant_mapping (
    qr_code, merchant_id, campaign_id, token_reward, stamp_reward,
    status, imported_by, imported_at, assignment_id)
  SELECT q.code, p_merchant_id, p_campaign_id, COALESCE(p_token_reward,1), 1,
         v_mapping_status, v_admin, now(), v_assignment_id
  FROM public.qr_master q
  WHERE q.sequence BETWEEN p_seq_start AND p_seq_end
  ON CONFLICT (qr_code) DO UPDATE SET
    merchant_id   = EXCLUDED.merchant_id,
    campaign_id   = EXCLUDED.campaign_id,
    token_reward  = EXCLUDED.token_reward,
    stamp_reward  = 1,
    status        = EXCLUDED.status,
    imported_by   = EXCLUDED.imported_by,
    imported_at   = now(),
    assignment_id = EXCLUDED.assignment_id;

  GET DIAGNOSTICS v_assigned = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'assignment_id', v_assignment_id,
    'assigned',      v_assigned,
    'code_start',    public.format_qr_code(p_seq_start),
    'code_end',      public.format_qr_code(p_seq_end));
END $$;

REVOKE ALL ON FUNCTION public.assign_qr_range(uuid,integer,integer,numeric,uuid,integer,integer,text,text,uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.assign_qr_range(uuid,integer,integer,numeric,uuid,integer,integer,text,text,uuid) TO authenticated;

-- ── 5. assignment status change helper (keeps mappings in sync) ──────────────
CREATE OR REPLACE FUNCTION public.set_assignment_status(
  p_assignment_id uuid,
  p_status        text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_mapping_status text;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_authorized');
  END IF;
  IF p_status NOT IN ('active','suspended','completed') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_status');
  END IF;

  UPDATE public.qr_assignments SET status = p_status WHERE id = p_assignment_id;

  -- suspended -> deactivate codes (engine stops rewarding); else activate.
  v_mapping_status := CASE WHEN p_status = 'suspended' THEN 'inactive' ELSE 'active' END;
  UPDATE public.qr_merchant_mapping
    SET status = v_mapping_status
  WHERE assignment_id = p_assignment_id
    -- never re-activate a code that has since been redeemed
    AND qr_code NOT IN (SELECT code FROM public.qr_master WHERE is_used = true);

  RETURN jsonb_build_object('ok', true);
END $$;

REVOKE ALL ON FUNCTION public.set_assignment_status(uuid,text) FROM public;
GRANT EXECUTE ON FUNCTION public.set_assignment_status(uuid,text) TO authenticated;

-- ── 6. get_qr_inventory(): per-batch Generated/Assigned/Redeemed/Available ───
-- Partitions every code exactly once:
--   redeemed = is_used; assigned = unused & active mapping; available = the rest
CREATE OR REPLACE FUNCTION public.get_qr_inventory()
RETURNS TABLE (
  batch_id   uuid,
  created_at timestamptz,
  generated  integer,
  assigned   bigint,
  redeemed   bigint,
  available  bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN RETURN; END IF;
  RETURN QUERY
    SELECT b.id, b.created_at, b.size,
      count(*) FILTER (WHERE NOT q.is_used AND mm.status = 'active')                       AS assigned,
      count(*) FILTER (WHERE q.is_used)                                                    AS redeemed,
      count(*) FILTER (WHERE NOT q.is_used AND (mm.qr_code IS NULL OR mm.status <> 'active')) AS available
    FROM public.qr_batches b
    LEFT JOIN public.qr_master q          ON q.batch_id = b.id
    LEFT JOIN public.qr_merchant_mapping mm ON mm.qr_code = q.code
    GROUP BY b.id, b.created_at, b.size
    ORDER BY b.created_at DESC;
END $$;

REVOKE ALL ON FUNCTION public.get_qr_inventory() FROM public;
GRANT EXECUTE ON FUNCTION public.get_qr_inventory() TO authenticated;
