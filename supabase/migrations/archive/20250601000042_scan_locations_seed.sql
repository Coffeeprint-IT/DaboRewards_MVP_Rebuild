-- =============================================================
-- Migration 042: Seed scan_locations for existing demo merchants
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause (Section E):
--   scan_locations table exists but has 0 rows.
--   Partners page shows only merchant names/logos — no outlets.
--   Partner Detail page does not exist in the codebase.
--   This migration seeds realistic outlet data for demo merchants.
--
-- NOTE: UUIDs use 'eee' prefix to avoid collision with other seed sets.
-- =============================================================

-- ── Coffee Bean & Tea Leaf outlets ───────────────────────────
INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00001-0000-0000-0000-000000000001'::uuid,
  m.id,
  'Coffee Bean Pavilion KL',
  'Lot G41, Ground Floor, Pavilion KL, 168 Jalan Bukit Bintang',
  'Kuala Lumpur',
  3.14893,
  101.71337
FROM public.merchants m
WHERE m.name = 'The Coffee Bean & Tea Leaf'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00001-0000-0000-0000-000000000002'::uuid,
  m.id,
  'Coffee Bean Mid Valley',
  'Lot K-014, Mid Valley Megamall, Lingkaran Syed Putra',
  'Kuala Lumpur',
  3.11760,
  101.67721
FROM public.merchants m
WHERE m.name = 'The Coffee Bean & Tea Leaf'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00001-0000-0000-0000-000000000003'::uuid,
  m.id,
  'Coffee Bean The Gardens',
  'LG-318, The Gardens Mall, Lingkaran Syed Putra',
  'Kuala Lumpur',
  3.11867,
  101.67673
FROM public.merchants m
WHERE m.name = 'The Coffee Bean & Tea Leaf'
ON CONFLICT (id) DO NOTHING;

-- ── Starbucks outlets ─────────────────────────────────────────
INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00002-0000-0000-0000-000000000001'::uuid,
  m.id,
  'Starbucks KLCC',
  'Level 2, Suria KLCC, Jalan Ampang',
  'Kuala Lumpur',
  3.15785,
  101.71244
FROM public.merchants m
WHERE m.name = 'Starbucks Malaysia'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00002-0000-0000-0000-000000000002'::uuid,
  m.id,
  'Starbucks Bangsar Shopping Centre',
  'Lot LG-11, Bangsar Shopping Centre, 285 Jalan Maarof',
  'Bangsar',
  3.12921,
  101.67012
FROM public.merchants m
WHERE m.name = 'Starbucks Malaysia'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00002-0000-0000-0000-000000000003'::uuid,
  m.id,
  'Starbucks Sunway Pyramid',
  'LG1-02, Sunway Pyramid, 3 Jalan PJS 11/15, Bandar Sunway',
  'Subang Jaya',
  3.07285,
  101.60719
FROM public.merchants m
WHERE m.name = 'Starbucks Malaysia'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00002-0000-0000-0000-000000000004'::uuid,
  m.id,
  'Starbucks 1 Utama',
  'LG-205, 1 Utama Shopping Centre, 1 Lebuh Bandar Utama',
  'Petaling Jaya',
  3.15081,
  101.61592
FROM public.merchants m
WHERE m.name = 'Starbucks Malaysia'
ON CONFLICT (id) DO NOTHING;

-- ── Pizza Hut outlets ─────────────────────────────────────────
INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00003-0000-0000-0000-000000000001'::uuid,
  m.id,
  'Pizza Hut Mid Valley',
  'LG-029, Mid Valley Megamall, Lingkaran Syed Putra',
  'Kuala Lumpur',
  3.11820,
  101.67731
FROM public.merchants m
WHERE m.name = 'Pizza Hut Malaysia'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00003-0000-0000-0000-000000000002'::uuid,
  m.id,
  'Pizza Hut Cheras Leisure Mall',
  'G-01, Cheras Leisure Mall, 2 Jalan Manis 6',
  'Cheras',
  3.09034,
  101.73829
FROM public.merchants m
WHERE m.name = 'Pizza Hut Malaysia'
ON CONFLICT (id) DO NOTHING;

-- ── KFC outlets ───────────────────────────────────────────────
INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00004-0000-0000-0000-000000000001'::uuid,
  m.id,
  'KFC Pavilion Bukit Jalil',
  'G-07, Pavilion Bukit Jalil, Persiaran Jalil 1',
  'Bukit Jalil',
  3.05718,
  101.67412
FROM public.merchants m
WHERE m.name = 'KFC Malaysia'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00004-0000-0000-0000-000000000002'::uuid,
  m.id,
  'KFC IOI City Mall',
  'LG-101, IOI City Mall, Lebuh IRC, IOI Resort City',
  'Putrajaya',
  2.96641,
  101.71221
FROM public.merchants m
WHERE m.name = 'KFC Malaysia'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00004-0000-0000-0000-000000000003'::uuid,
  m.id,
  'KFC Setapak Central',
  'F01, Setapak Central Mall, No. 1 Jalan Taman Ibu Kota',
  'Setapak',
  3.19841,
  101.71390
FROM public.merchants m
WHERE m.name = 'KFC Malaysia'
ON CONFLICT (id) DO NOTHING;

-- ── Ayam Gepuk Pak Gembus outlets ────────────────────────────
INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00005-0000-0000-0000-000000000001'::uuid,
  m.id,
  'Ayam Gepuk NU Sentral',
  'A-01-08, NU Sentral, No. 1 Jalan Tun Hussein Onn',
  'Brickfields',
  3.13254,
  101.68651
FROM public.merchants m
WHERE m.name = 'Ayam Gepuk Pak Gembus'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00005-0000-0000-0000-000000000002'::uuid,
  m.id,
  'Ayam Gepuk MyTown',
  'LG-19, MyTown Shopping Centre, 6 Jalan Cochrane',
  'Cheras',
  3.12001,
  101.72561
FROM public.merchants m
WHERE m.name = 'Ayam Gepuk Pak Gembus'
ON CONFLICT (id) DO NOTHING;

-- ── Demo Partner Store outlets ────────────────────────────────
INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
VALUES
  (
    'eee00006-0000-0000-0000-000000000001'::uuid,
    'ddd00001-0000-0000-0000-000000000001'::uuid,
    'Demo Store Main Branch',
    '1 Demo Street, Level 1',
    'Kuala Lumpur',
    3.14800,
    101.70500
  ),
  (
    'eee00006-0000-0000-0000-000000000002'::uuid,
    'ddd00001-0000-0000-0000-000000000001'::uuid,
    'Demo Store City Branch',
    '22 Demo Avenue, Ground Floor',
    'Petaling Jaya',
    3.10700,
    101.60600
  )
ON CONFLICT (id) DO NOTHING;
