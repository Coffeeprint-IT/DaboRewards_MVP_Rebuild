-- =============================================================
-- Migration 064: expose reward category on admin_list_redemptions
-- =============================================================
-- Adds reward_category (from the joined reward_catalog) so the admin
-- Redemptions screen can filter by category alongside status. Adding an
-- output column changes the return type → drop then recreate + re-grant.
-- Reuses existing reward_catalog.category; no new columns/tables.
-- =============================================================

DROP FUNCTION IF EXISTS public.admin_list_redemptions(integer);

CREATE OR REPLACE FUNCTION public.admin_list_redemptions(p_limit integer DEFAULT 200)
RETURNS TABLE (
  id              uuid,
  redemption_code text,
  status          text,
  points_spent    integer,
  redeemed_at     timestamptz,
  expires_at      timestamptz,
  used_at         timestamptz,
  user_id         uuid,
  user_name       text,
  user_phone      text,
  reward_id       uuid,
  reward_name     text,
  reward_image    text,
  reward_category text,
  used_by         uuid,
  used_by_name    text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  UPDATE public.reward_redemptions
  SET    status = 'expired'
  WHERE  status = 'active' AND expires_at IS NOT NULL AND expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.redemption_code, rr.status, rr.points_spent,
           rr.redeemed_at, rr.expires_at, rr.used_at,
           rr.user_id, u.full_name, u.phone,
           rr.reward_id, rc.name, rc.image_url, rc.category,
           rr.used_by, au.full_name
    FROM  public.reward_redemptions rr
    JOIN  public.users          u  ON u.id  = rr.user_id
    JOIN  public.reward_catalog rc ON rc.id = rr.reward_id
    LEFT JOIN public.users      au ON au.id = rr.used_by
    ORDER BY rr.redeemed_at DESC
    LIMIT p_limit;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_redemptions(integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_list_redemptions(integer) TO authenticated;
