-- Add image_url column to missions table
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'missions' AND column_name = 'image_url'
  ) THEN
    ALTER TABLE public.missions ADD COLUMN image_url text;
  END IF;
END $$;

-- Add is_repeatable and campaign_id columns if they don't exist (safety)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'missions' AND column_name = 'is_repeatable'
  ) THEN
    ALTER TABLE public.missions ADD COLUMN is_repeatable boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'missions' AND column_name = 'reset_strategy'
  ) THEN
    ALTER TABLE public.missions ADD COLUMN reset_strategy text;
  END IF;
END $$;

-- Create missions storage bucket if it doesn't exist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('missions', 'missions', true, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','image/gif'])
ON CONFLICT (id) DO NOTHING;
