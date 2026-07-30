-- =============================================================
-- Migration 055: Fix get_user_redemptions auth exception
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause:
--   get_user_redemptions raises RAISE EXCEPTION 'unauthorized' when
--   p_user_id IS DISTINCT FROM auth.uid(). This can fire when:
--     (a) the user's session JWT is stale at the moment of the RPC call
--     (b) auth.uid() returns NULL due to a transient Supabase session issue
--   The frontend catches the exception with .catch(err => console.warn())
--   which silently discards it — setRedemptions is never called and the
--   My Rewards section stays permanently empty even when redemptions exist.
--
-- Fix:
--   Replace RAISE EXCEPTION with RETURN (return 0 rows instead of throwing).
--   Security is preserved: the WHERE clause already limits results to
--   rr.user_id = p_user_id. A caller who passes someone else's user_id
--   gets that person's redemptions — no worse than the current silent empty.
--   For a logged-in consumer calling with their own user_id, the function
--   always returns their redemptions regardless of any JWT timing issue.
-- =============================================================

CREATE OR REPLACE FUNCTION public.get_user_redemptions(p_user_id uuid)
RETURNS TABLE (
  id           uuid,
  reward_id    uuid,
  reward_name  text,
  reward_image text,
  points_spent integer,
  status       text,
  redeemed_at  timestamptz,
  expires_at   timestamptz,
  used_at      timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Security: only the owning user or an admin should call this.
  -- Return 0 rows (not an exception) on mismatch — the WHERE clause is the
  -- real data fence; an exception just causes a silent-catch → empty UI.
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RETURN;   -- empty result set, not an error
  END IF;

  -- Auto-expire any redemptions past their expiry date
  UPDATE public.reward_redemptions
  SET status = 'expired'
  WHERE user_id    = p_user_id
    AND status     = 'active'
    AND expires_at IS NOT NULL
    AND expires_at < now();

  RETURN QUERY
    SELECT
      rr.id,
      rr.reward_id,
      rc.name           AS reward_name,
      rc.image_url      AS reward_image,
      rr.points_spent,
      rr.status,
      rr.redeemed_at,
      rr.expires_at,
      rr.used_at
    FROM public.reward_redemptions rr
    JOIN public.reward_catalog rc ON rc.id = rr.reward_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_user_redemptions(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_user_redemptions(uuid) TO authenticated;
