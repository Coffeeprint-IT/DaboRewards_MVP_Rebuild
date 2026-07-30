-- ============================================================================
--  Fix admin_adjust_wallet double-counting stamps into users.total_stamps.
--
--  Symptom: admin Users tab tier badge (from users.tier, derived from
--  total_stamps) disagreed with the Stmp column (wallet.stamps). A user with
--  wallet.stamps = 29 showed total_stamps = 43 -> "Captain", and the gap (14)
--  equalled the amount last added via admin "Adjust Wallet".
--
--  Cause: admin_adjust_wallet was written BEFORE trg_sync_tier_on_stamp_change
--  existed. It updates wallet.stamps (which now fires the trigger that sets
--  users.total_stamps = NEW.stamps + recomputes tier), and THEN ALSO manually
--  does `total_stamps + p_stamps` again -> the delta is applied twice.
--
--  Fix: admin_adjust_wallet only updates the wallet; the trigger is the single
--  place that mirrors wallet.stamps -> users.total_stamps + tier. Plus a
--  one-time re-backfill to heal current drift.
--
--  (admin_reset_wallet / admin_reset_user also set total_stamps = 0 / tier =
--  rookie manually, but that MATCHES what the trigger computes for stamps = 0,
--  so they stay consistent and also need to reset current_stamp_progress —
--  left as-is.)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_adjust_wallet(
  p_user_id uuid,
  p_points  integer DEFAULT 0,
  p_tokens  integer DEFAULT 0,
  p_tickets integer DEFAULT 0,
  p_stamps  integer DEFAULT 0
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Update wallet balances. Changing stamps fires trg_sync_tier_on_stamp_change,
  -- which mirrors wallet.stamps -> users.total_stamps and recomputes users.tier.
  -- Do NOT touch users.total_stamps/tier here (that previously double-counted).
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
$function$;

-- One-time re-backfill: heal current drift from the real wallet balance.
UPDATE public.users u
   SET total_stamps = w.stamps,
       tier         = public.get_tier_for_stamps(w.stamps::integer)
  FROM public.wallet w
 WHERE w.user_id = u.id
   AND (u.total_stamps IS DISTINCT FROM w.stamps
        OR u.tier IS DISTINCT FROM public.get_tier_for_stamps(w.stamps::integer));
