-- =============================================================
-- Migration 048: Dynamic tiers table + real tier multipliers
-- =============================================================
-- Creates a tiers table so admins can configure tier thresholds,
-- multipliers, and benefits without code changes.
-- Updates get_tier_multiplier() to read from this table.
-- Updates claim_qr to use CEIL rounding for fractional token results.
-- =============================================================

-- ── 1. Create tiers table ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tiers (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL UNIQUE,
  slug             text        NOT NULL UNIQUE
                                CHECK (slug IN ('rookie', 'scout', 'captain', 'elite')),
  min_stamps       integer     NOT NULL CHECK (min_stamps >= 0),
  token_multiplier numeric     NOT NULL DEFAULT 1.0 CHECK (token_multiplier > 0),
  description      text,
  benefits         text[]      NOT NULL DEFAULT '{}',
  icon             text        NOT NULL DEFAULT '🌱',
  color_hex        text        NOT NULL DEFAULT '#9A9A9A',
  sort_order       integer     NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE TRIGGER tiers_set_updated_at
  BEFORE UPDATE ON public.tiers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ── 2. RLS ────────────────────────────────────────────────────────────────────
ALTER TABLE public.tiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY tiers_public_read  ON public.tiers FOR SELECT USING (true);
CREATE POLICY tiers_admin_all    ON public.tiers FOR ALL    USING (public.is_admin());

-- ── 3. Seed default values ────────────────────────────────────────────────────
INSERT INTO public.tiers (name, slug, min_stamps, token_multiplier, description, benefits, icon, color_hex, sort_order)
VALUES
  ('Rookie',  'rookie',  0,   1.0,
   'Starting tier for all new members',
   ARRAY['Access to all active campaigns', 'Standard QR scanning rewards (1× tokens)', 'Daily streak bonuses', 'Full reward catalog access'],
   '🌱', '#9A9A9A', 1),
  ('Scout',   'scout',   10,  1.5,
   'Unlocks after 10 stamps — 1.5× token rewards',
   ARRAY['All Rookie benefits', 'Access to Scout-exclusive campaigns', 'Priority notifications for new promotions', '1.5× token multiplier on QR scans'],
   '⚡', '#52B4F7', 2),
  ('Captain', 'captain', 30,  2.0,
   'Unlocks after 30 stamps — 2× token rewards',
   ARRAY['All Scout benefits', 'Early access to new partner campaigns', 'Double entries on campaign launch days', '2× token multiplier on QR scans'],
   '🏆', '#FEBF46', 3),
  ('Elite',   'elite',   100, 3.0,
   'Unlocks after 100 stamps — maximum tier with 3× token rewards',
   ARRAY['All Captain benefits', 'VIP campaign access with premium prize pools', '3× token multiplier on QR scans', 'Dedicated priority support channel'],
   '👑', '#9A4EF9', 4)
ON CONFLICT (slug) DO UPDATE SET
  token_multiplier = EXCLUDED.token_multiplier,
  min_stamps       = EXCLUDED.min_stamps,
  benefits         = EXCLUDED.benefits,
  description      = EXCLUDED.description,
  icon             = EXCLUDED.icon,
  color_hex        = EXCLUDED.color_hex,
  sort_order       = EXCLUDED.sort_order;

-- ── 4. Update get_tier_multiplier to read from tiers table ────────────────────
CREATE OR REPLACE FUNCTION public.get_tier_multiplier(p_user_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT t.token_multiplier
     FROM public.tiers t
     JOIN public.users u ON u.tier = t.slug
     WHERE u.id = p_user_id),
    1.0
  );
$$;

-- ── 5. Update claim_qr: use CEIL rounding for tier multiplier ─────────────────
--   Example: Scout (1.5×) on base 1 token → CEIL(1.5) = 2 tokens
--   Example: Captain (2×) on base 1 token → CEIL(2.0) = 2 tokens
--   Example: Elite (3×) on base 1 token → CEIL(3.0) = 3 tokens
CREATE OR REPLACE FUNCTION public.claim_qr(
  p_user_id uuid,
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  tokens_earned      integer,
  stamps_earned      integer,
  locked_until       timestamptz,
  attempts_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_qr              RECORD;
  v_sec             RECORD;
  v_mapping         RECORD;
  v_multiplier      numeric;
  v_base_tokens     integer := 1;
  v_final_tokens    integer;
  v_merchant_id     uuid    := NULL;
  v_location_id     uuid    := NULL;
  v_campaign_id     uuid    := NULL;
  v_max_attempts    integer;
  v_lockout_mins    integer;
  v_new_count       integer;
BEGIN
  IF p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;

  -- Ensure wallet row exists
  INSERT INTO public.wallet (user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;

  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr FROM public.qr_master WHERE code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::integer, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::integer, NULL::integer, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, NULL::integer, NULL::integer, v_sec.lu, 0::integer;
    RETURN;
  END IF;

  IF v_sec.pin <> p_pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;
    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count,
          locked_until = now() + (v_lockout_mins || ' minutes')::interval,
          last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'pin_locked'::text, NULL::integer, NULL::integer,
        (now() + (v_lockout_mins || ' minutes')::interval), 0::integer;
    ELSE
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::integer, NULL::integer,
        NULL::timestamptz, (v_max_attempts - v_new_count)::integer;
    END IF;
    RETURN;
  END IF;

  UPDATE public.qr_security
  SET failed_attempt_count = 0, locked_until = NULL, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  SELECT merchant_id, location_id, campaign_id, COALESCE(token_reward, 1) AS token_reward
  INTO v_mapping FROM public.qr_merchant_mapping WHERE qr_code = p_qr_code;

  IF FOUND THEN
    v_merchant_id := v_mapping.merchant_id;
    v_location_id := v_mapping.location_id;
    v_campaign_id := v_mapping.campaign_id;
    v_base_tokens := v_mapping.token_reward;
  END IF;

  v_multiplier   := public.get_tier_multiplier(p_user_id);
  -- Use CEIL so Scout (1.5×), Captain (2×), Elite (3×) round UP correctly
  v_final_tokens := GREATEST(1, CEIL(v_base_tokens * v_multiplier)::integer);

  UPDATE public.qr_master SET is_used = TRUE, used_by = p_user_id, used_at = now() WHERE id = v_qr.id;

  PERFORM public._credit_wallet(p_user_id, 'tokens', v_final_tokens);
  PERFORM public._credit_wallet(p_user_id, 'stamps', 1);

  UPDATE public.users
  SET total_stamps = total_stamps + 1,
      tier = CASE
        WHEN total_stamps + 1 >= 100 THEN 'elite'
        WHEN total_stamps + 1 >= 30  THEN 'captain'
        WHEN total_stamps + 1 >= 10  THEN 'scout'
        ELSE 'rookie'
      END
  WHERE id = p_user_id;

  BEGIN
    INSERT INTO public.claim_history (user_id, qr_id, merchant_id, location_id, campaign_id, tokens_earned, stamps_earned, tier_multiplier, base_token_reward)
    VALUES (p_user_id, v_qr.id, v_merchant_id, v_location_id, v_campaign_id, v_final_tokens, 1, v_multiplier, v_base_tokens);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    INSERT INTO public.analytics (event_type, user_id, metadata)
    VALUES ('qr_claim', p_user_id,
      jsonb_build_object('qr_code', p_qr_code, 'merchant_id', v_merchant_id, 'campaign_id', v_campaign_id, 'tokens_earned', v_final_tokens, 'multiplier', v_multiplier));
  EXCEPTION WHEN OTHERS THEN NULL; END;

  BEGIN
    PERFORM public.increment_mission_progress(p_user_id, 'scan_qr', NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  RETURN QUERY SELECT 'claimed'::text, v_final_tokens, 1::integer, NULL::timestamptz, NULL::integer;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.claim_qr(uuid, text, text) TO authenticated;
