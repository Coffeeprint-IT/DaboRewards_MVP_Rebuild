-- =============================================================
-- Migration 035: Admin wallet RPCs (bypass RLS)
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause fixed:
--   The wallet table has only SELECT policies (design intent:
--   "All writes via RPCs with SECURITY DEFINER"). admin.ts was
--   calling supabase.from('wallet').update() directly, which RLS
--   silently blocks — no error is thrown, 0 rows are updated,
--   and the UI shows a wrong optimistic value until next refresh.
--
-- Two new SECURITY DEFINER RPCs replace the direct-table writes:
--   admin_adjust_wallet  — apply ±delta to a user's wallet
--   admin_reset_wallet   — zero out all balances for a user
--
-- Both enforce is_admin() before mutating.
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
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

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
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.admin_reset_wallet(uuid) TO authenticated;
