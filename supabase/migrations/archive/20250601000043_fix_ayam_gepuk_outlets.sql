-- =============================================================
-- Migration 043: Fix Ayam Gepuk outlet seeding (name mismatch)
-- Branch: feature/consumer-demo-env
-- =============================================================
-- Root cause:
--   Migration 042 seeded outlets for 'Ayam Gepuk Pak Gembus' but
--   the merchant in this DB is named 'Ayam Gepuk AG'.
--   The INSERT ... SELECT ... WHERE m.name = 'Ayam Gepuk Pak Gembus'
--   matched 0 rows → 0 outlets were created.
--
-- Fix: Insert outlets directly using the known merchant UUID.
-- =============================================================

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00005-0000-0000-0000-000000000001'::uuid,
  m.id,
  'Ayam Gepuk AG – NU Sentral',
  'A-01-08, NU Sentral, No. 1 Jalan Tun Hussein Onn',
  'Brickfields',
  3.13254,
  101.68651
FROM public.merchants m
WHERE m.name ILIKE '%ayam gepuk%'
LIMIT 1
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.scan_locations (id, merchant_id, name, address, city, latitude, longitude)
SELECT
  'eee00005-0000-0000-0000-000000000002'::uuid,
  m.id,
  'Ayam Gepuk AG – MyTown',
  'LG-19, MyTown Shopping Centre, 6 Jalan Cochrane',
  'Cheras',
  3.12001,
  101.72561
FROM public.merchants m
WHERE m.name ILIKE '%ayam gepuk%'
LIMIT 1
ON CONFLICT (id) DO NOTHING;
