-- =============================================================
-- Migration 056: Fix "column reference status is ambiguous"
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause:
--   get_user_redemptions uses RETURNS TABLE (..., status text, ...).
--   This declares "status" as a PL/pgSQL OUT column variable.
--   Inside the function body, bare "status" now refers to BOTH:
--     (a) the OUT variable   (PL/pgSQL RETURNS TABLE parameter)
--     (b) the table column   (reward_redemptions.status)
--
--   The UPDATE inside the function has:
--     WHERE user_id = p_user_id
--       AND status  = 'active'    ← PostgreSQL cannot resolve which "status"
--
--   PostgreSQL raises: "column reference "status" is ambiguous"
--   and the entire RPC call fails. The frontend catches the error
--   silently → My Rewards shows "No active rewards yet".
--
--   This is the same issue fixed for spin_wheel (migration 036),
--   claim_qr (migration 037/052/054), and redeem_reward (migration 047).
--   I introduced it in migration 055 by omitting the pragma.
--
-- Fix:
--   Add #variable_conflict use_column as the FIRST line of the function body.
--   This instructs PostgreSQL to prefer table column references over OUT
--   variable references when names conflict — exactly what we need.
--
-- Authorization behaviour (confirmed correct and unchanged):
--   - p_user_id = auth.uid()          → returns user's own redemptions ✅
--   - p_user_id ≠ auth.uid()          → returns 0 rows (RETURN) ✅
--   - p_user_id = auth.uid() + admin  → returns user's redemptions ✅
--   User A CANNOT see User B's rewards: the WHERE + auth check together
--   make cross-user access impossible.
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
#variable_conflict use_column
BEGIN
  -- Security gate: return empty (not an error) if caller is not the owner.
  -- Empty is indistinguishable from "no redemptions" — same privacy outcome,
  -- without the RAISE EXCEPTION that the frontend was silently swallowing.
  IF p_user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
    RETURN;
  END IF;

  -- Auto-expire any active redemptions that have passed their expiry date.
  -- "status" here unambiguously refers to reward_redemptions.status (use_column).
  UPDATE public.reward_redemptions
  SET    status     = 'expired'
  WHERE  user_id    = p_user_id
    AND  status     = 'active'
    AND  expires_at IS NOT NULL
    AND  expires_at < now();

  -- Return all redemptions for this user, newest first.
  -- Every column reference is qualified with a table alias for clarity.
  RETURN QUERY
    SELECT
      rr.id,
      rr.reward_id,
      rc.name       AS reward_name,
      rc.image_url  AS reward_image,
      rr.points_spent,
      rr.status,
      rr.redeemed_at,
      rr.expires_at,
      rr.used_at
    FROM  public.reward_redemptions rr
    JOIN  public.reward_catalog     rc ON rc.id = rr.reward_id
    WHERE rr.user_id = p_user_id
    ORDER BY rr.redeemed_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_user_redemptions(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_user_redemptions(uuid) TO authenticated;
