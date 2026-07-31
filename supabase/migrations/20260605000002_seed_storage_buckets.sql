-- Migration: 20260605000002_seed_storage_buckets
-- Creates all required storage buckets and their RLS policies.
-- Safe to run on existing databases — ON CONFLICT DO UPDATE is idempotent,
-- and all policy CREATE statements are guarded with IF NOT EXISTS checks.

-- =============================================================
-- BUCKETS
-- =============================================================

-- user-avatars: public read, user can upload their own avatar
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('user-avatars', 'user-avatars', true, 5242880,
  ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public             = true,
  file_size_limit    = 5242880,
  allowed_mime_types = ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp'];

-- Media buckets: public read, authenticated write
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('campaigns',      'campaigns',      true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('ads',            'ads',            true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('merchant-media', 'merchant-media', true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('rewards',        'rewards',        true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('prizes',         'prizes',         true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif']),
  ('missions',       'missions',       true,  10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Private buckets: admin only
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('qr-exports', 'qr-exports', false, 52428800, ARRAY['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/zip','text/csv']),
  ('qr-images',  'qr-images',  false, 52428800, ARRAY['image/png','image/svg+xml','application/zip'])
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- =============================================================
-- STORAGE POLICIES
-- =============================================================

-- user-avatars
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='user_avatars_public_read') THEN
    CREATE POLICY "user_avatars_public_read" ON storage.objects
      FOR SELECT USING (bucket_id = 'user-avatars');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='user_avatars_self_insert') THEN
    CREATE POLICY "user_avatars_self_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = 'avatars');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='user_avatars_self_update') THEN
    CREATE POLICY "user_avatars_self_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = 'avatars');
  END IF;
END $$;

-- campaigns, ads, merchant-media, rewards, prizes, missions
-- public read + authenticated write/update/delete
DO $$
DECLARE b text;
BEGIN
  FOREACH b IN ARRAY ARRAY['campaigns','ads','merchant-media','rewards','prizes','missions'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='public_read_'||b) THEN
      EXECUTE format('CREATE POLICY "public_read_%s" ON storage.objects FOR SELECT USING (bucket_id = %L)', b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_insert_'||b) THEN
      EXECUTE format('CREATE POLICY "auth_insert_%s" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = %L)', b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_update_'||b) THEN
      EXECUTE format('CREATE POLICY "auth_update_%s" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = %L)', b, b);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='auth_delete_'||b) THEN
      EXECUTE format('CREATE POLICY "auth_delete_%s" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = %L)', b, b);
    END IF;
  END LOOP;
END $$;

-- qr-exports, qr-images: admin only
DO $$
DECLARE b text;
BEGIN
  FOREACH b IN ARRAY ARRAY['qr-exports','qr-images'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='admin_all_'||b) THEN
      EXECUTE format('CREATE POLICY "admin_all_%s" ON storage.objects FOR ALL TO authenticated USING (bucket_id = %L AND public.is_admin())', b, b);
    END IF;
  END LOOP;
END $$;
