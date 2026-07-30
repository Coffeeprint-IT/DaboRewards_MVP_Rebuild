-- =============================================================
-- Migration 005: Helper functions and private utilities
-- These are called internally by RPCs — not exposed directly.
-- =============================================================

-- =============================================================
-- is_weak_pin
-- Replicates the TypeScript isWeakPIN from packages/utils/src/pin.ts.
-- Used inside generate_qr_batch and regenerate_pin RPCs.
-- =============================================================
CREATE OR REPLACE FUNCTION public.is_weak_pin(p_pin text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT p_pin = ANY(ARRAY[
    '000000', '111111', '222222', '333333', '444444',
    '555555', '666666', '777777', '888888', '999999',
    '123456', '234567', '345678', '456789', '654321',
    '012345', '987654', '000123', '999000'
  ]);
$$;

-- =============================================================
-- get_tier_multiplier
-- MVP: always returns 1.0 (all users are Rookie).
-- Future: lookup tier → multiplier table when promotion engine is built.
-- =============================================================
CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 1.0::numeric;
$$;

-- =============================================================
-- get_system_config_int
-- Reads an integer value from system_config by key.
-- Falls back to p_default if the key is missing.
-- =============================================================
CREATE OR REPLACE FUNCTION public.get_system_config_int(p_key text, p_default integer)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT value::integer FROM public.system_config WHERE key = p_key),
    p_default
  );
$$;

-- =============================================================
-- _credit_wallet  (private — no public GRANT)
-- Adds an amount to one wallet currency column atomically.
-- Called by: complete_mission, spin_wheel, claim_qr (for tokens+stamps).
-- =============================================================
CREATE OR REPLACE FUNCTION public._credit_wallet(
  p_user_id     uuid,
  p_reward_type text,
  p_amount      integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.wallet
  SET
    points  = points  + CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  + CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets + CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;
END;
$$;

-- =============================================================
-- _debit_wallet  (private — no public GRANT)
-- Deducts an amount from one wallet currency column.
-- Acquires a row-level lock (FOR UPDATE) to serialize concurrent debits.
-- Returns FALSE if balance is insufficient; TRUE on success.
-- Called by: spin_wheel (tokens), enter_campaign (tickets).
-- =============================================================
CREATE OR REPLACE FUNCTION public._debit_wallet(
  p_user_id     uuid,
  p_reward_type text,
  p_amount      integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance integer;
BEGIN
  -- Lock the wallet row to prevent concurrent over-spend
  SELECT
    CASE p_reward_type
      WHEN 'points'  THEN points
      WHEN 'tokens'  THEN tokens
      WHEN 'tickets' THEN tickets
      ELSE NULL
    END
  INTO v_balance
  FROM public.wallet
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance IS NULL THEN
    RAISE EXCEPTION 'wallet_not_found for user %', p_user_id;
  END IF;

  IF v_balance < p_amount THEN
    RETURN FALSE;
  END IF;

  UPDATE public.wallet
  SET
    points  = points  - CASE WHEN p_reward_type = 'points'  THEN p_amount ELSE 0 END,
    tokens  = tokens  - CASE WHEN p_reward_type = 'tokens'  THEN p_amount ELSE 0 END,
    tickets = tickets - CASE WHEN p_reward_type = 'tickets' THEN p_amount ELSE 0 END
  WHERE user_id = p_user_id;

  RETURN TRUE;
END;
$$;

-- =============================================================
-- Seed: qr_sequence_current
-- Counter used by generate_qr_batch to assign non-overlapping
-- code ranges across concurrent batch requests.
-- =============================================================
INSERT INTO public.system_config (key, value, description)
VALUES ('qr_sequence_current', '0', 'Highest QR sequence number issued (used by generate_qr_batch)')
ON CONFLICT (key) DO NOTHING;

-- =============================================================
-- Grant execute on public-facing helpers only
-- Private helpers (_credit_wallet, _debit_wallet) intentionally
-- have no public GRANT — they are called by SECURITY DEFINER RPCs only.
-- =============================================================
REVOKE EXECUTE ON FUNCTION public.is_weak_pin(text)                   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_tier_multiplier(uuid)            FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_system_config_int(text, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public._credit_wallet(uuid, text, integer)  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public._debit_wallet(uuid, text, integer)   FROM PUBLIC;
