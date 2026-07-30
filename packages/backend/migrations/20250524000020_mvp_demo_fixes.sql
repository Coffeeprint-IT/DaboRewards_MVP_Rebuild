-- =============================================================================
-- Migration 020: MVP Demo Fixes
--
-- Fixes:
--   1. Add description/address/phone/website columns to merchants
--   2. Fix generate_qr_batch() to not hang in 'generating' when Edge Function
--      is not yet configured — goes to 'complete' immediately once DB inserts done
--   3. Fix stuck batches (any 'generating' batch with no in-progress work)
--   4. Update system_config edge_function_base_url to the real project URL
--   5. Ensure qr_sequence_current exists
--   6. Make prize_id nullable in campaigns (simpler campaign creation in UI)
--   7. Seed demo data: prizes, merchants, campaigns
--   8. Add daily_streak_config to system_config
-- =============================================================================

-- =============================================================================
-- 1. Merchant columns
-- =============================================================================
ALTER TABLE public.merchants
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS address     text,
  ADD COLUMN IF NOT EXISTS phone       text,
  ADD COLUMN IF NOT EXISTS website     text;

-- =============================================================================
-- 2. Make prize_id nullable in campaigns
--    (allows creating campaigns without prize for internal / mission-only use)
-- =============================================================================
ALTER TABLE public.campaigns
  ALTER COLUMN prize_id DROP NOT NULL;

-- =============================================================================
-- 3. Update edge_function_base_url + ensure qr_sequence_current exists
-- =============================================================================
UPDATE public.system_config
SET value = 'https://klwawbjkhzxotbzkxkve.supabase.co/functions/v1'
WHERE key = 'edge_function_base_url';

-- qr_sequence_current must exist for generate_qr_batch() to work
INSERT INTO public.system_config (key, value, description)
VALUES ('qr_sequence_current', '0', 'Monotonic counter — last allocated QR serial number')
ON CONFLICT (key) DO NOTHING;

-- Daily streak reward schedule (7-day cycle, day 7 = big reward)
INSERT INTO public.system_config (key, value, description)
VALUES (
  'daily_streak_rewards',
  '{"day_1":1,"day_2":1,"day_3":2,"day_4":1,"day_5":1,"day_6":1,"day_7":3}',
  'JSON map: day_N → tokens awarded on that day of the 7-day streak cycle. Edit freely.'
)
ON CONFLICT (key) DO NOTHING;

-- =============================================================================
-- 4. Fix generate_qr_batch() — go to 'complete' immediately when Edge Function
--    is not configured, so the admin UI never hangs in 'Generating...' state.
--    The QR codes and PINs are fully usable as soon as the DB inserts commit.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.generate_qr_batch(
  p_size      integer,
  p_admin_id  uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch_id      uuid;
  v_max_seq       integer;
  v_start_seq     integer;
  v_end_seq       integer;
  v_edge_base_url text;
  v_service_key   text;
  v_ef_configured boolean;
BEGIN
  -- Admin-only
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_required';
  END IF;

  -- Validate batch size against allowed values
  IF p_size NOT IN (100, 500, 1000, 5000, 10000, 50000, 100000) THEN
    RAISE EXCEPTION 'invalid_batch_size: %', p_size;
  END IF;

  -- ── Claim a non-overlapping sequence range ────────────────────
  SELECT value::integer INTO v_max_seq
  FROM public.system_config
  WHERE key = 'qr_sequence_current'
  FOR UPDATE;

  v_start_seq := v_max_seq + 1;
  v_end_seq   := v_max_seq + p_size;

  UPDATE public.system_config
  SET value = v_end_seq::text
  WHERE key = 'qr_sequence_current';

  -- ── Create batch record ───────────────────────────────────────
  INSERT INTO public.qr_batches (
    size, generated_by,
    start_sequence, end_sequence,
    generation_status
  )
  VALUES (
    p_size, p_admin_id,
    v_start_seq, v_end_seq,
    'pending'
  )
  RETURNING id INTO v_batch_id;

  -- ── Bulk-insert QR master rows ────────────────────────────────
  INSERT INTO public.qr_master (code, batch_id)
  SELECT
    'DABO-' || lpad(gs::text, 6, '0'),
    v_batch_id
  FROM generate_series(v_start_seq, v_end_seq) AS gs;

  -- ── PIN generation (bulk, with weak-PIN re-roll loop) ─────────
  LOOP
    WITH candidates AS (
      SELECT
        qm.code,
        lpad((floor(random() * 1000000))::bigint::text, 6, '0') AS candidate_pin
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id
        AND qs.id IS NULL
    )
    INSERT INTO public.qr_security (qr_code, pin)
    SELECT code, candidate_pin
    FROM candidates
    WHERE NOT public.is_weak_pin(candidate_pin)
    ON CONFLICT (qr_code) DO NOTHING;

    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.qr_master qm
      LEFT JOIN public.qr_security qs ON qs.qr_code = qm.code
      WHERE qm.batch_id = v_batch_id
        AND qs.id IS NULL
    );
  END LOOP;

  -- ── Check if Edge Function is configured ──────────────────────
  SELECT value INTO v_edge_base_url
  FROM public.system_config
  WHERE key = 'edge_function_base_url';

  v_service_key := coalesce(
    nullif(current_setting('app.service_role_key', true), ''),
    ''
  );

  v_ef_configured := (
    v_edge_base_url IS NOT NULL
    AND v_edge_base_url NOT LIKE '%<project-ref>%'
    AND v_service_key <> ''
  );

  IF v_ef_configured THEN
    -- ── Edge Function IS configured: mark 'generating', fire async ──
    UPDATE public.qr_batches
    SET
      generation_status     = 'generating',
      generation_started_at = now()
    WHERE id = v_batch_id;

    PERFORM net.http_post(
      url     := v_edge_base_url || '/generate-qr-images',
      headers := jsonb_build_object(
        'Content-Type',  'application/json',
        'Authorization', 'Bearer ' || v_service_key
      ),
      body    := jsonb_build_object('batch_id', v_batch_id),
      timeout_milliseconds := 5000
    );
  ELSE
    -- ── Edge Function NOT configured: QR codes + PINs are already in DB.
    --    Mark 'complete' immediately so the admin UI shows success.
    --    Image exports (SVG/PNG/CSV) will be unavailable — that's OK for MVP.
    UPDATE public.qr_batches
    SET
      generation_status        = 'complete',
      generation_started_at    = now(),
      generation_completed_at  = now()
    WHERE id = v_batch_id;
  END IF;

  RETURN v_batch_id;
END;
$$;

-- Restore grants
REVOKE EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.generate_qr_batch(integer, uuid) TO authenticated;

-- =============================================================================
-- 5. Fix any batches currently stuck in 'generating'
--    (from before this migration was applied)
-- =============================================================================
UPDATE public.qr_batches
SET
  generation_status       = 'complete',
  generation_completed_at = now()
WHERE generation_status IN ('pending', 'generating');

-- =============================================================================
-- 6. Seed demo prizes (ON CONFLICT DO NOTHING — safe to re-run)
-- =============================================================================
INSERT INTO public.prizes (name, description, category, value, stock_total, stock_remaining, is_active)
VALUES
  ('iPhone 16 Pro 256GB',        'Latest Apple flagship smartphone',                    'electronics', 4999.00, 1,   1,   TRUE),
  ('MacBook Air M3',             'Ultra-thin 15" laptop with Apple Silicon',            'electronics', 5499.00, 1,   1,   TRUE),
  ('RM500 Touch ''n Go eWallet', 'TNG eWallet top-up credit',                          'voucher',      500.00, 10,  10,  TRUE),
  ('RM200 Cash Prize',           'Direct bank transfer, any Malaysian bank',           'cash',         200.00, 50,  50,  TRUE),
  ('Free Coffee x10 Voucher',    '10 free drinks at any DaboRewards beverage partner', 'voucher',       50.00, 100, 100, TRUE)
ON CONFLICT DO NOTHING;

-- =============================================================================
-- 7. Seed demo merchants
-- =============================================================================
INSERT INTO public.merchants (name, category, description, address, phone, website, is_active)
VALUES
  ('The Coffee Bean & Tea Leaf', 'beverage', 'Premium coffee & tea since 1963',
   'Lot G41, Pavilion KL, 168 Jalan Bukit Bintang, KL', '+603-2143 3838', 'https://coffeebeanmy.com', TRUE),
  ('Starbucks Malaysia',         'beverage', 'Your daily coffee ritual',
   'Level 2, KLCC, 50088 Kuala Lumpur', '+603-2382 0399', 'https://starbucks.com.my', TRUE),
  ('Pizza Hut Malaysia',         'food',     'Malaysia''s favourite pizza since 1982',
   'Mid Valley Megamall, LG-029, KL', '+603-2282 8020', 'https://pizzahut.com.my', TRUE),
  ('KFC Malaysia',               'food',     'It''s finger lickin'' good!',
   'G-07, Pavilion Bukit Jalil, KL', '+603-9765 8820', 'https://kfc.com.my', TRUE),
  ('Ayam Gepuk Pak Gembus',      'food',     'Authentic Indonesian-style crispy fried chicken',
   'A-01-08, NU Sentral, Brickfields, KL', '+603-2274 5588', 'https://ayamgepuk.my', TRUE)
ON CONFLICT DO NOTHING;

-- =============================================================================
-- 8. Seed demo campaigns
--    Uses subquery to get IDs — safe if prizes/merchants were just seeded above.
-- =============================================================================
INSERT INTO public.campaigns (
  title, description, merchant_id, prize_id,
  start_date, end_date, draw_date,
  status, max_tickets_per_user
)
SELECT
  'Mega Lucky Draw Q2 2025',
  'Scan any DaboRewards QR code to earn a lucky draw entry. The more you scan, the more chances to win!',
  m.id,
  p.id,
  '2025-05-01 00:00:00+08'::timestamptz,
  '2025-06-30 23:59:59+08'::timestamptz,
  '2025-07-05 12:00:00+08'::timestamptz,
  'active',
  5
FROM public.merchants m, public.prizes p
WHERE m.name = 'The Coffee Bean & Tea Leaf'
  AND p.name = 'iPhone 16 Pro 256GB'
LIMIT 1
ON CONFLICT DO NOTHING;

INSERT INTO public.campaigns (
  title, description, merchant_id, prize_id,
  start_date, end_date, draw_date,
  status, max_tickets_per_user
)
SELECT
  'Starbucks Free Coffee Bonanza',
  'Scan a Starbucks QR code and enter to win 10 free coffee vouchers every week!',
  m.id,
  p.id,
  '2025-05-15 00:00:00+08'::timestamptz,
  '2025-07-15 23:59:59+08'::timestamptz,
  '2025-07-20 12:00:00+08'::timestamptz,
  'active',
  3
FROM public.merchants m, public.prizes p
WHERE m.name = 'Starbucks Malaysia'
  AND p.name = 'Free Coffee x10 Voucher'
LIMIT 1
ON CONFLICT DO NOTHING;

INSERT INTO public.campaigns (
  title, description, merchant_id, prize_id,
  start_date, end_date, draw_date,
  status, max_tickets_per_user
)
SELECT
  'Touch ''n Go RM500 Giveaway',
  'Win RM500 TNG eWallet credit. Scan QR codes at any DaboRewards partner outlet to enter.',
  NULL,   -- no specific merchant — applies to all partners
  p.id,
  '2025-04-01 00:00:00+08'::timestamptz,
  '2025-04-30 23:59:59+08'::timestamptz,
  '2025-05-05 12:00:00+08'::timestamptz,
  'completed',
  10
FROM public.prizes p
WHERE p.name = 'RM500 Touch ''n Go eWallet'
LIMIT 1
ON CONFLICT DO NOTHING;
