-- =============================================================
-- Migration 20260603000002: Fix admin_adjust_wallet tier sync
--
-- Problem:
--   admin_adjust_wallet updates wallet.stamps but never syncs
--   users.total_stamps or recalculates users.tier. This means
--   admins can manually adjust stamps in the dashboard but the
--   tier shown in the consumer app and admin panel stays stale.
--
-- Fix:
--   1. Add get_tier_for_stamps() helper — reads min_stamps from
--      the tiers table so tier thresholds are admin-configurable.
--   2. Update admin_adjust_wallet to sync users.total_stamps and
--      recalculate users.tier after any stamp adjustment.
--   3. Update admin_reset_wallet to reset users.total_stamps and
--      users.tier to rookie.
-- =============================================================

-- ── 1. get_tier_for_stamps (reads from tiers table) ──────────────────────────
CREATE OR REPLACE FUNCTION public.get_tier_for_stamps(p_stamps integer)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT slug FROM public.tiers
     WHERE min_stamps <= p_stamps
     ORDER BY min_stamps DESC
     LIMIT 1),
    'rookie'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.get_tier_for_stamps(integer) FROM PUBLIC;

-- ── 2. admin_adjust_wallet — now syncs total_stamps + tier ───────────────────
CREATE OR REPLACE FUNCTION public.admin_adjust_wallet(
  p_user_id  uuid,
  p_points   integer DEFAULT 0,
  p_tokens   integer DEFAULT 0,
  p_tickets  integer DEFAULT 0,
  p_stamps   integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_stamps integer;
  v_new_tier   text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Update wallet balances
  UPDATE public.wallet
  SET
    points  = GREATEST(0, points  + p_points),
    tokens  = GREATEST(0, tokens  + p_tokens),
    tickets = GREATEST(0, tickets + p_tickets),
    stamps  = GREATEST(0, stamps  + p_stamps)
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  -- If stamps were adjusted, sync users.total_stamps and recalculate tier
  IF p_stamps <> 0 THEN
    SELECT GREATEST(0, total_stamps + p_stamps)
    INTO v_new_stamps
    FROM public.users
    WHERE id = p_user_id;

    IF FOUND THEN
      v_new_tier := public.get_tier_for_stamps(v_new_stamps);

      UPDATE public.users
      SET total_stamps = v_new_stamps,
          tier         = v_new_tier
      WHERE id = p_user_id;
    END IF;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, integer, integer, integer, integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, integer, integer, integer, integer) TO authenticated;

-- ── 3. admin_reset_wallet — now also resets total_stamps + tier ──────────────
CREATE OR REPLACE FUNCTION public.admin_reset_wallet(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  UPDATE public.wallet
  SET points = 0, tokens = 0, tickets = 0, stamps = 0
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  UPDATE public.users
  SET total_stamps = 0, current_stamp_progress = 0, tier = 'rookie'
  WHERE id = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) TO authenticated;
