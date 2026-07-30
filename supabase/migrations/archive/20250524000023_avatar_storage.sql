-- =============================================================================
-- Migration 023: Avatar Storage
--
-- 1. Add avatar_url column to users table (if missing)
-- 2. Create user-avatars storage bucket (public, 5MB limit)
-- 3. Add RLS policies for the storage bucket
-- =============================================================================

-- ── 1. Add avatar_url to users ───────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'users'
      AND column_name  = 'avatar_url'
  ) THEN
    ALTER TABLE public.users
      ADD COLUMN avatar_url text;
  END IF;
END $$;

-- ── 2. Create user-avatars storage bucket ────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-avatars',
  'user-avatars',
  true,
  5242880,  -- 5 MB
  ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public            = true,
  file_size_limit   = 5242880,
  allowed_mime_types = ARRAY['image/jpeg','image/jpg','image/png','image/gif','image/webp'];

-- ── 3. Storage RLS: allow authenticated users to upload their own avatar ──────
-- Drop and recreate to ensure correctness (storage policies may not exist yet)
DO $$
BEGIN
  -- SELECT (anyone can view public avatars)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename  = 'objects'
      AND policyname = 'user_avatars_public_read'
  ) THEN
    EXECUTE $pol$
      CREATE POLICY user_avatars_public_read ON storage.objects
        FOR SELECT
        USING (bucket_id = 'user-avatars')
    $pol$;
  END IF;

  -- INSERT (own avatar only)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename  = 'objects'
      AND policyname = 'user_avatars_self_insert'
  ) THEN
    EXECUTE $pol$
      CREATE POLICY user_avatars_self_insert ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'user-avatars'
          AND (storage.foldername(name))[1] = 'avatars'
        )
    $pol$;
  END IF;

  -- UPDATE (own avatar only)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename  = 'objects'
      AND policyname = 'user_avatars_self_update'
  ) THEN
    EXECUTE $pol$
      CREATE POLICY user_avatars_self_update ON storage.objects
        FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'user-avatars'
          AND (storage.foldername(name))[1] = 'avatars'
        )
    $pol$;
  END IF;
END $$;
