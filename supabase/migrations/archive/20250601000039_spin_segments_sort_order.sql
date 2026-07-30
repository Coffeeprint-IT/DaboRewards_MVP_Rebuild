-- =============================================================
-- Migration 039: Add sort_order to spin_segments
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause (Section D1-D3):
--   spin_segments has no sort_order column.
--   Segments render in UUID insertion order (non-deterministic).
--   Admin has no UI to reorder segments.
--
-- Fix: Add sort_order integer column.
--      Backfill existing rows with sequential order by created_at (or id).
--      Update spin_wheel RPC sort order.
--      Admin UI will add up/down buttons (TypeScript change in 039 UI step).
-- =============================================================

ALTER TABLE public.spin_segments
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

-- Backfill existing rows with sequential sort_order
DO $$
DECLARE
  v_row  RECORD;
  v_seq  integer := 1;
BEGIN
  FOR v_row IN
    SELECT id FROM public.spin_segments
    ORDER BY id
  LOOP
    UPDATE public.spin_segments
    SET sort_order = v_seq
    WHERE id = v_row.id;
    v_seq := v_seq + 1;
  END LOOP;
END;
$$;

-- Expose sort_order to authenticated users (SELECT already granted via RLS)
-- No additional grants needed — the column inherits table-level grants.
