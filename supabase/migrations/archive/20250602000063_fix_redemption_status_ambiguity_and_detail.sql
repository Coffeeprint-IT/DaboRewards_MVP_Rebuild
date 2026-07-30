-- =============================================================
-- Migration 063: fix ambiguous "status" + enrich redemption detail
-- =============================================================
--  1. admin_list_redemptions — the RETURNS TABLE OUT columns (status,
--     expires_at, …) collided with the real reward_redemptions columns in the
--     auto-expire UPDATE → "column reference status is ambiguous".
--     Fix: add `#variable_conflict use_column` (same technique already used in
--     get_user_redemptions) so bare column names resolve to the table column.
--  2. get_user_redemptions — also return the reward's description + category
--     (existing reward_catalog fields) so the consumer detail modal can show
--     what the reward is. No new columns/tables.
-- =============================================================

-- ── 1. admin_list_redemptions — resolve ambiguity ──────────────────────────────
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
           rr.reward_id, rc.name, rc.image_url,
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

-- ── 2. get_user_redemptions — add reward description + category ─────────────────
-- Return-type change → drop then recreate + re-grant.
DROP FUNCTION IF EXISTS public.get_user_redemptions(uuid);

CREATE OR REPLACE FUNCTION public.get_user_redemptions(p_user_id uuid)
RETURNS TABLE (
  id                 uuid,
  reward_id          uuid,
  reward_name        text,
  reward_image       text,
  points_spent       integer,
  status             text,
  redeemed_at        timestamptz,
  expires_at         timestamptz,
  used_at            timestamptz,
  redemption_code    text,
  reward_description text,
  reward_category    text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RETURN;
  END IF;

  UPDATE public.reward_redemptions
  SET    status     = 'expired'
  WHERE  user_id    = p_user_id
    AND  status     = 'active'
    AND  expires_at IS NOT NULL
    AND  expires_at < now();

  RETURN QUERY
    SELECT rr.id, rr.reward_id, rc.name, rc.image_url, rr.points_spent,
           rr.status, rr.redeemed_at, rr.expires_at, rr.used_at, rr.redemption_code,
           rc.description, rc.category
    FROM  public.reward_redemptions rr
    JOIN  public.reward_catalog     rc ON rc.id = rr.reward_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_user_redemptions(uuid) TO authenticated;
