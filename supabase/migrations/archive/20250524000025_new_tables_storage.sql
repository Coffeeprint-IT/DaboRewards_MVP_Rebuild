-- =============================================================================
-- Migration 025: New Tables, Storage Buckets, Image Columns
-- =============================================================================

-- ── 1. sponsored_ads ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sponsored_ads (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id    uuid        REFERENCES public.merchants(id) ON DELETE SET NULL,
  title          text        NOT NULL,
  subtitle       text,
  banner_url     text,
  logo_url       text,
  cta_text       text        DEFAULT 'Visit Now',
  cta_url        text,
  bg_color_from  text        DEFAULT '#FEBF46',
  bg_color_to    text        DEFAULT '#F59E0B',
  display_order  integer     DEFAULT 0,
  is_active      boolean     NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sponsored_ads ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='sponsored_ads' AND policyname='sponsored_ads_public_read') THEN
    CREATE POLICY sponsored_ads_public_read ON public.sponsored_ads FOR SELECT USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='sponsored_ads' AND policyname='sponsored_ads_admin_all') THEN
    CREATE POLICY sponsored_ads_admin_all ON public.sponsored_ads FOR ALL TO authenticated
      USING (public.is_admin()) WITH CHECK (public.is_admin());
  END IF;
END $$;

GRANT SELECT ON public.sponsored_ads TO anon, authenticated;

-- ── 2. reward_catalog ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.reward_catalog (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  description      text,
  image_url        text,
  category         text        DEFAULT 'voucher',
  points_required  integer     NOT NULL DEFAULT 500,
  stock_total      integer     NOT NULL DEFAULT 100,
  stock_remaining  integer     NOT NULL DEFAULT 100,
  is_active        boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.reward_catalog ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='reward_catalog' AND policyname='reward_catalog_public_read') THEN
    CREATE POLICY reward_catalog_public_read ON public.reward_catalog FOR SELECT USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='reward_catalog' AND policyname='reward_catalog_admin_all') THEN
    CREATE POLICY reward_catalog_admin_all ON public.reward_catalog FOR ALL TO authenticated
      USING (public.is_admin()) WITH CHECK (public.is_admin());
  END IF;
END $$;

GRANT SELECT ON public.reward_catalog TO anon, authenticated;

-- ── 3. referrals table ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.referrals (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id      uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referred_user_id uuid        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referral_code    text        NOT NULL,
  status           text        NOT NULL DEFAULT 'pending'
                               CHECK (status IN ('pending','rewarded','expired')),
  referrer_rewarded boolean    NOT NULL DEFAULT false,
  new_user_rewarded boolean    NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (referred_user_id)
);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='referrals' AND policyname='referrals_admin_all') THEN
    CREATE POLICY referrals_admin_all ON public.referrals FOR ALL TO authenticated
      USING (public.is_admin()) WITH CHECK (public.is_admin());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='referrals' AND policyname='referrals_own_read') THEN
    CREATE POLICY referrals_own_read ON public.referrals FOR SELECT TO authenticated
      USING (referrer_id = auth.uid() OR referred_user_id = auth.uid());
  END IF;
END $$;

GRANT SELECT ON public.referrals TO authenticated;

-- ── 4. Add image columns to existing tables ──────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='merchants' AND column_name='banner_url')
  THEN ALTER TABLE public.merchants ADD COLUMN banner_url text; END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='campaigns' AND column_name='thumbnail_url')
  THEN ALTER TABLE public.campaigns ADD COLUMN thumbnail_url text; END IF;
END $$;

-- ── 5. Storage buckets ────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('campaigns',      'campaigns',      true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('ads',            'ads',            true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('merchant-media', 'merchant-media', true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('rewards',        'rewards',        true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('prizes',         'prizes',         true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS: public read + authenticated write for all media buckets
DO $$
DECLARE
  buckets text[] := ARRAY['campaigns','ads','merchant-media','rewards','prizes'];
  b text;
BEGIN
  FOREACH b IN ARRAY buckets LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='public_read_'||b) THEN
      EXECUTE format($p$CREATE POLICY "public_read_%s" ON storage.objects FOR SELECT USING (bucket_id = '%s')$p$, b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_insert_'||b) THEN
      EXECUTE format($p$CREATE POLICY "auth_insert_%s" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = '%s')$p$, b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_update_'||b) THEN
      EXECUTE format($p$CREATE POLICY "auth_update_%s" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = '%s')$p$, b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_delete_'||b) THEN
      EXECUTE format($p$CREATE POLICY "auth_delete_%s" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = '%s')$p$, b, b);
    END IF;
  END LOOP;
END $$;

-- ── 6. Seed sponsored ads ────────────────────────────────────────────────────
INSERT INTO public.sponsored_ads (title, subtitle, cta_text, bg_color_from, bg_color_to, display_order, is_active)
VALUES
  ('StarBucks Coffee', 'Buy any drink, get 2x points today!',      'Visit Now', '#FEBF46', '#F59E0B', 1, true),
  ('Pizza Hut',        'Get 1 free stamp with every large pizza!',  'Order Now', '#FC6868', '#DC2626', 2, true),
  ('KFC',              'Earn 50 bonus points on orders above RM20', 'Order Now', '#9A4EF9', '#6B2CC7', 3, true)
ON CONFLICT DO NOTHING;

-- ── 7. Seed reward catalog ───────────────────────────────────────────────────
INSERT INTO public.reward_catalog (name, description, category, points_required, stock_total, stock_remaining, is_active)
VALUES
  ('Free Coffee Voucher', '1 free drink at any DaboRewards beverage partner',  'voucher',    200, 500, 500, true),
  ('RM5 Cash Voucher',    'RM5 e-wallet credit (TnG or Boost)',                'cash',       500, 200, 200, true),
  ('RM10 Cash Voucher',   'RM10 e-wallet credit (TnG or Boost)',               'cash',       900, 100, 100, true),
  ('Premium Gift Box',    'Mystery gift box from DaboRewards partners',        'gift',      2500,  50,  50, true),
  ('Movie Ticket',        '1 GSC or TGV cinema ticket',                        'experience', 800, 300, 300, true)
ON CONFLICT DO NOTHING;

-- ── 8. Backfill referrals table from users.referred_by ──────────────────────
INSERT INTO public.referrals (referrer_id, referred_user_id, referral_code, status, referrer_rewarded, new_user_rewarded)
SELECT u.referred_by, u.id, r.referral_code, 'rewarded', true, true
FROM public.users u
JOIN public.users r ON r.id = u.referred_by
WHERE u.referred_by IS NOT NULL
ON CONFLICT (referred_user_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
