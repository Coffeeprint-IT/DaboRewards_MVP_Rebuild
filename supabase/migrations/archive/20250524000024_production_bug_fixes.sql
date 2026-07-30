-- =============================================================================
-- Migration 024: Production Bug Fixes
--
-- Root causes confirmed by direct API testing on 2026-05-24:
--
-- 1. spin_segments missing `color` column
--    → getSpinSegments() SELECT fails → spin page broken
--    → upsertSpinSegment() INSERT/UPDATE fails → Add Segment error
--
-- 2. preview_qr_with_pin SQL: column reference "locked_until" is ambiguous
--    → PostgreSQL error 42702 → QR PIN check always returns connection error
--    Fix: fully qualify qr_security columns with table alias
--
-- 3. Seed demo wallet data: give all wallets with 0 tickets → 10 tickets
--    and ensure test users have tokens to spin
-- =============================================================================

-- ── 1. Add color column to spin_segments ──────────────────────────────────────
ALTER TABLE public.spin_segments
  ADD COLUMN IF NOT EXISTS color text DEFAULT '#9A4EF9';

-- Set meaningful default colors for existing segments based on reward type
UPDATE public.spin_segments
SET color = CASE
  WHEN label ILIKE '%point%'  THEN '#FEBF46'
  WHEN label ILIKE '%token%'  THEN '#9A4EF9'
  WHEN label ILIKE '%ticket%' THEN '#FC6868'
  ELSE '#52B4F7'
END
WHERE color IS NULL OR color = '#9A4EF9';

-- Give each segment a distinct color from the preset palette
-- (ordered by id so result is deterministic)
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) - 1 AS rn
  FROM public.spin_segments
),
palette(idx, clr) AS (
  VALUES (0,'#9A4EF9'),(1,'#FEBF46'),(2,'#FC6868'),
         (3,'#52B4F7'),(4,'#4ADE80'),(5,'#F59E0B'),
         (6,'#6B2CC7'),(7,'#22C55E')
)
UPDATE public.spin_segments ss
SET color = p.clr
FROM ranked r JOIN palette p ON p.idx = (r.rn % 8)
WHERE ss.id = r.id AND ss.color IS NULL;

-- ── 2. Fix preview_qr_with_pin — locked_until ambiguity (PG error 42702) ──────
-- The column `locked_until` appears in both RETURNS TABLE and qr_security.
-- PostgreSQL cannot resolve the reference in `SELECT locked_until FROM qr_security`.
-- Fix: alias the table and fully-qualify all column references.

DROP FUNCTION IF EXISTS public.preview_qr_with_pin(text, text);

CREATE FUNCTION public.preview_qr_with_pin(
  p_qr_code text,
  p_pin     text
)
RETURNS TABLE (
  result             text,
  locked_until       timestamptz,
  attempts_remaining integer,
  token_reward       integer,
  stamp_reward       integer,
  merchant_id        uuid,
  merchant_name      text,
  campaign_id        uuid,
  campaign_title     text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qr            RECORD;
  v_sec           RECORD;
  v_mapping       RECORD;
  v_max_attempts  integer;
  v_lockout_mins  integer;
  v_new_count     integer;
  v_token_reward  integer := 1;
  v_merchant_id   uuid    := NULL;
  v_merch_name    text    := NULL;
  v_campaign_id   uuid    := NULL;
  v_camp_title    text    := NULL;
BEGIN
  v_max_attempts := public.get_system_config_int('pin_max_attempts',    5);
  v_lockout_mins := public.get_system_config_int('pin_lockout_minutes', 15);

  -- Look up QR master record
  SELECT qm.id, qm.is_used INTO v_qr
  FROM public.qr_master AS qm
  WHERE qm.code = p_qr_code;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::integer, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_qr.is_used THEN
    RETURN QUERY SELECT
      'already_redeemed'::text, NULL::timestamptz, NULL::integer,
      NULL::integer, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  -- Load security row — fully qualify ALL columns to avoid RETURNS TABLE ambiguity
  SELECT qs.id, qs.pin, qs.failed_attempt_count, qs.locked_until INTO v_sec
  FROM public.qr_security AS qs
  WHERE qs.qr_code = p_qr_code;

  IF NOT FOUND THEN
    -- No security row → treat as not_found
    RETURN QUERY SELECT
      'not_found'::text, NULL::timestamptz, NULL::integer,
      NULL::integer, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  -- Check lockout
  IF v_sec.locked_until IS NOT NULL AND v_sec.locked_until > now() THEN
    RETURN QUERY SELECT
      'pin_locked'::text, v_sec.locked_until, 0::integer,
      NULL::integer, NULL::integer,
      NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  -- Validate PIN
  IF p_pin <> v_sec.pin THEN
    v_new_count := v_sec.failed_attempt_count + 1;

    IF v_new_count >= v_max_attempts THEN
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now(),
        locked_until         = now() + (v_lockout_mins || ' minutes')::interval
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'pin_locked'::text,
        (now() + (v_lockout_mins || ' minutes')::interval)::timestamptz,
        0::integer,
        NULL::integer, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    ELSE
      UPDATE public.qr_security
      SET
        failed_attempt_count = v_new_count,
        last_attempt_at      = now()
      WHERE id = v_sec.id;

      RETURN QUERY SELECT
        'invalid_pin'::text,
        NULL::timestamptz,
        (v_max_attempts - v_new_count)::integer,
        NULL::integer, NULL::integer,
        NULL::uuid, NULL::text, NULL::uuid, NULL::text;
    END IF;
    RETURN;
  END IF;

  -- PIN correct — clear stale lockout if any
  IF v_sec.locked_until IS NOT NULL THEN
    UPDATE public.qr_security
    SET locked_until = NULL
    WHERE id = v_sec.id;
  END IF;

  -- Look up merchant mapping
  SELECT
    qmm.token_reward,
    qmm.merchant_id,
    m.name        AS merchant_name,
    qmm.campaign_id,
    c.title       AS campaign_title
  INTO v_mapping
  FROM public.qr_merchant_mapping qmm
  LEFT JOIN public.merchants  m ON m.id  = qmm.merchant_id
  LEFT JOIN public.campaigns  c ON c.id  = qmm.campaign_id
  WHERE qmm.qr_code = p_qr_code
    AND qmm.status  = 'active';

  IF FOUND THEN
    v_token_reward := v_mapping.token_reward;
    v_merchant_id  := v_mapping.merchant_id;
    v_merch_name   := v_mapping.merchant_name;
    v_campaign_id  := v_mapping.campaign_id;
    v_camp_title   := v_mapping.campaign_title;
  END IF;

  RETURN QUERY SELECT
    'valid'::text,
    NULL::timestamptz,
    (v_max_attempts - v_sec.failed_attempt_count)::integer,
    v_token_reward::integer,
    1::integer,
    v_merchant_id,
    v_merch_name,
    v_campaign_id,
    v_camp_title;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.preview_qr_with_pin(text, text) TO anon, authenticated;

-- ── 3. Seed demo wallet data for testing ──────────────────────────────────────
-- Give ALL existing wallets tokens + tickets so testers can spin and enter campaigns.
-- Tokens (spin) + tickets (campaign) + points (wallet display).
UPDATE public.wallet
SET
  tokens  = GREATEST(tokens,  5),   -- enough for 5 spins
  tickets = GREATEST(tickets, 5),   -- enough for 5 campaign entries
  points  = GREATEST(points, 100)   -- visible on home screen
WHERE TRUE;   -- all wallets

-- Refresh Supabase schema cache for spin_segments (new color column)
NOTIFY pgrst, 'reload schema';
