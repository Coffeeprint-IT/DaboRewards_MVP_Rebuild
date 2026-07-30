-- =============================================================
-- Migration 038: Fix admin_adjust_wallet / admin_reset_wallet
--               to sync users.total_stamps + tier
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause (Section A):
--   admin_adjust_wallet (migration 035) only updates public.wallet.
--   It does NOT sync public.users.total_stamps or public.users.tier.
--   AdminUsers.tsx reads u.total_stamps and u.tier from the users row.
--   Consumer reads wallet.stamps for display.
--   → Admin sees stale (0) stamps / "Rookie" even after adjustment.
--
-- Fix: After updating wallet, recompute total_stamps from wallet.stamps
--      and derive tier from the new total. Also fix admin_reset_wallet.
-- =============================================================

-- ── admin_adjust_wallet ───────────────────────────────────────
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
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Update wallet first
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

  -- Only sync if stamps changed
  IF p_stamps <> 0 THEN
    SELECT stamps INTO v_new_stamps
    FROM public.wallet
    WHERE user_id = p_user_id;

    UPDATE public.users
    SET
      total_stamps = v_new_stamps,
      tier = CASE
        WHEN v_new_stamps >= 100 THEN 'elite'
        WHEN v_new_stamps >= 30  THEN 'captain'
        WHEN v_new_stamps >= 10  THEN 'scout'
        ELSE 'rookie'
      END
    WHERE id = p_user_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, integer, integer, integer, integer) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_adjust_wallet(uuid, integer, integer, integer, integer) TO authenticated;

-- ── admin_reset_wallet ────────────────────────────────────────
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

  -- Reset users table to match
  UPDATE public.users
  SET
    total_stamps = 0,
    tier         = 'rookie'
  WHERE id = p_user_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) TO authenticated;
