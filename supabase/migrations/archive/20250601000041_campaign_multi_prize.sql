-- =============================================================
-- Migration 041: Campaign multi-prize support
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause (Section C):
--   campaigns.prize_id is a single FK → only one prize per campaign.
--   Real requirement: Grand / First / Second / Third / Consolation
--   prizes per campaign, each with a rank, quantity, and winner count.
--
-- Strategy:
--   1. Create campaign_prizes junction table
--      (campaign_id, prize_id, rank_label, quantity, winners_count)
--   2. Migrate existing campaigns.prize_id data → campaign_prizes
--   3. Keep campaigns.prize_id column for now (backward compat) but
--      mark it nullable via a comment — will remove in a later migration.
--   4. Add RLS + grants on campaign_prizes
--   5. Add RPCs for admin CRUD on campaign prizes
-- =============================================================

-- Step 1: Create campaign_prizes table
CREATE TABLE IF NOT EXISTS public.campaign_prizes (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id    uuid        NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  prize_id       uuid        NOT NULL REFERENCES public.prizes(id) ON DELETE RESTRICT,
  rank_label     text        NOT NULL DEFAULT 'Grand Prize'
                               CHECK (rank_label IN (
                                 'Grand Prize', '1st Prize', '2nd Prize',
                                 '3rd Prize', 'Consolation Prize', 'Special Prize'
                               )),
  sort_order     integer     NOT NULL DEFAULT 1,
  quantity       integer     NOT NULL DEFAULT 1 CHECK (quantity > 0),
  winners_count  integer     NOT NULL DEFAULT 0 CHECK (winners_count >= 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Step 2: Migrate existing prize_id data to campaign_prizes
INSERT INTO public.campaign_prizes (campaign_id, prize_id, rank_label, sort_order, quantity, winners_count)
SELECT
  c.id,
  c.prize_id,
  'Grand Prize',
  1,
  1,
  0
FROM public.campaigns c
WHERE c.prize_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Step 3: RLS on campaign_prizes
ALTER TABLE public.campaign_prizes ENABLE ROW LEVEL SECURITY;

CREATE POLICY campaign_prizes_select_all
  ON public.campaign_prizes FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY campaign_prizes_admin_all
  ON public.campaign_prizes FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT ON public.campaign_prizes TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.campaign_prizes TO authenticated;

-- Step 4: admin_upsert_campaign_prize RPC
CREATE OR REPLACE FUNCTION public.admin_upsert_campaign_prize(
  p_campaign_id   uuid,
  p_prize_id      uuid,
  p_rank_label    text    DEFAULT 'Grand Prize',
  p_sort_order    integer DEFAULT 1,
  p_quantity      integer DEFAULT 1,
  p_id            uuid    DEFAULT NULL   -- NULL = insert, non-NULL = update
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.campaign_prizes (
      campaign_id, prize_id, rank_label, sort_order, quantity
    )
    VALUES (p_campaign_id, p_prize_id, p_rank_label, p_sort_order, p_quantity)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.campaign_prizes
    SET
      prize_id    = p_prize_id,
      rank_label  = p_rank_label,
      sort_order  = p_sort_order,
      quantity    = p_quantity
    WHERE id = p_id AND campaign_id = p_campaign_id
    RETURNING id INTO v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'campaign_prize_not_found: %', p_id;
    END IF;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_upsert_campaign_prize(uuid, uuid, text, integer, integer, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_upsert_campaign_prize(uuid, uuid, text, integer, integer, uuid) TO authenticated;

-- Step 5: admin_delete_campaign_prize RPC
CREATE OR REPLACE FUNCTION public.admin_delete_campaign_prize(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  DELETE FROM public.campaign_prizes WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'campaign_prize_not_found: %', p_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_campaign_prize(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_delete_campaign_prize(uuid) TO authenticated;
