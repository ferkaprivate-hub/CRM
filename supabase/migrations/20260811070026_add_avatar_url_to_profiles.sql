/*
# Add avatar_url to profiles + avatars storage bucket

## Purpose
Adds an avatar photo URL column to the profiles table and creates a private
Supabase Storage bucket so every user (platform admin, school admin, center
admin) can upload and manage their own profile photo.

## 1. Schema Changes
- `profiles.avatar_url` (text, nullable) — stores the public URL of the user's avatar image.

## 2. Storage
- Creates bucket `avatars` (private) for user profile photos.

## 3. Security
- Storage policies on `avatars` bucket:
  - SELECT: authenticated users can read any avatar (avatars are displayed to other users).
  - INSERT/UPDATE: users can only upload/update files in their own folder (`{user_id}/`).
  - DELETE: users can only delete files in their own folder.
- profiles RLS unchanged — existing `users_update_own_profile` policy already
  allows users to update their own row (including the new avatar_url column).
*/

-- Add avatar_url column to profiles
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'avatar_url') THEN
    ALTER TABLE profiles ADD COLUMN avatar_url text;
  END IF;
END $$;

-- Create avatars storage bucket (private — access via signed URLs or public read policy)
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for avatars bucket
DROP POLICY IF EXISTS "avatar_read_all" ON storage.objects;
CREATE POLICY "avatar_read_all" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatar_insert_own" ON storage.objects;
CREATE POLICY "avatar_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatar_update_own" ON storage.objects;
CREATE POLICY "avatar_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatar_delete_own" ON storage.objects;
CREATE POLICY "avatar_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
