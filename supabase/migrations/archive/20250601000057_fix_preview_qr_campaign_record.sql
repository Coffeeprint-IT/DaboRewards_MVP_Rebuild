-- =============================================================
-- Migration 057: Fix "record v_campaign is not assigned yet"
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause:
--   preview_qr_with_pin (migration 054) declares:
--     v_campaign RECORD;
--
--   The body conditionally assigns it:
--     IF FOUND AND v_mapping.campaign_id IS NOT NULL THEN
--       SELECT title INTO v_campaign FROM public.campaigns ...;
--     END IF;
--
--   For QR 900002 (and all QRs without a campaign):
--     qr_merchant_mapping.campaign_id = NULL
--     → the IF condition is FALSE
--     → SELECT INTO v_campaign is NEVER executed
--     → v_campaign remains an UNINITIALIZED RECORD (no row type assigned)
--
--   In the RETURN QUERY:
--     (CASE WHEN v_campaign IS NOT NULL THEN v_campaign.title ELSE NULL END)::text
--     PostgreSQL accesses the uninitialized RECORD → throws:
--     "record v_campaign is not assigned yet"
--
--   This causes previewQR() to throw, which ScanFlow.tsx catches as
--   "Connection Error" — even though QR validation succeeded.
--
--   Campaign is OPTIONAL on a QR. A merchant QR without a campaign must
--   work perfectly normally, awarding tokens + stamps.
--
-- Fix:
--   Replace `v_campaign RECORD` with `v_campaign_title text := NULL`.
--   A text variable initialized to NULL is safe to use in CASE/IS NULL
--   checks without any row-type assignment requirement.
--   The RETURN QUERY uses v_campaign_title directly (no CASE needed).
--
--   DROP required because return-type column order/types are unchanged but
--   the function was originally created with CREATE (not CREATE OR REPLACE)
--   so we must replace it cleanly.
-- =============================================================

DROP FUNCTION IF EXISTS public.preview_qr_with_pin(text, text, uuid);

CREATE FUNCTION public.preview_qr_with_pin(
  p_qr_code   text,
  p_pin       text,
  p_user_id   uuid DEFAULT NULL
)
RETURNS TABLE (
  result               text,
  locked_until         timestamptz,
  attempts_remaining   integer,
  token_reward         numeric,
  actual_token_reward  numeric,
  stamp_reward         integer,
  merchant_id          uuid,
  merchant_name        text,
  campaign_id          uuid,
  campaign_title       text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_qr               RECORD;
  v_sec              RECORD;
  v_mapping          RECORD;
  v_campaign_title   text    := NULL;   -- text, NOT RECORD — safe to check IS NULL
  v_merchant_id      uuid    := NULL;
  v_merchant_name    text    := NULL;
  v_campaign_id      uuid    := NULL;
  v_new_count        integer;
  v_max_attempts     integer;
  v_lockout_mins     integer;
  v_base_tokens      numeric := 1.0;
  v_multiplier       numeric := 1.0;
  v_mapping_found    boolean := FALSE;
BEGIN
  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  SELECT id, is_used INTO v_qr
  FROM public.qr_master WHERE code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT 'already_redeemed'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT pin, failed_attempt_count, locked_until AS lu INTO v_sec
  FROM public.qr_security WHERE qr_code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_sec.lu IS NOT NULL AND v_sec.lu > now() THEN
    RETURN QUERY SELECT 'pin_locked'::text, v_sec.lu, 0::integer,
      NULL::numeric, NULL::numeric, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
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
      RETURN QUERY SELECT 'pin_locked'::text,
        (now() + (v_lockout_mins || ' minutes')::interval), 0::integer,
        NULL::numeric, NULL::numeric, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    ELSE
      UPDATE public.qr_security
      SET failed_attempt_count = v_new_count, last_attempt_at = now()
      WHERE qr_code = p_qr_code;
      RETURN QUERY SELECT 'invalid_pin'::text, NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer,
        NULL::numeric, NULL::numeric, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    END IF;
    RETURN;
  END IF;

  -- PIN correct — reset failed attempts
  UPDATE public.qr_security
  SET failed_attempt_count = 0, last_attempt_at = now()
  WHERE qr_code = p_qr_code;

  -- Resolve merchant/campaign binding (campaign is OPTIONAL)
  SELECT m.token_reward, m.merchant_id, m.campaign_id,
         mer.name AS merchant_name
  INTO v_mapping
  FROM public.qr_merchant_mapping m
  LEFT JOIN public.merchants mer ON mer.id = m.merchant_id
  WHERE m.qr_code = p_qr_code;

  IF FOUND THEN
    v_mapping_found := TRUE;
    v_base_tokens   := COALESCE(v_mapping.token_reward, 1.0);
    v_merchant_id   := v_mapping.merchant_id;
    v_merchant_name := v_mapping.merchant_name;
    v_campaign_id   := v_mapping.campaign_id;

    -- Resolve campaign title ONLY when a campaign_id exists
    -- Uses a scalar text variable — never triggers "record not assigned" error
    IF v_campaign_id IS NOT NULL THEN
      SELECT title INTO v_campaign_title
      FROM public.campaigns
      WHERE id = v_campaign_id;
      -- If campaign row not found, v_campaign_title stays NULL (safe)
    END IF;
  END IF;

  -- Apply tier multiplier when caller is authenticated
  IF p_user_id IS NOT NULL THEN
    IF p_user_id = auth.uid() OR auth.uid() IS NULL THEN
      v_multiplier := public.get_tier_multiplier(p_user_id);
    END IF;
  END IF;

  -- Return preview — all variables are scalars, none can be "not assigned"
  RETURN QUERY SELECT
    'valid'::text,
    NULL::timestamptz,
    NULL::integer,
    v_base_tokens,
    GREATEST(0.1::numeric, v_base_tokens * v_multiplier),
    1::integer,
    v_merchant_id,
    v_merchant_name,
    v_campaign_id,
    v_campaign_title;
END;
$$;

GRANT EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text, uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text, uuid) TO authenticated;
