/*
# Add user/org context to chat_threads

## Purpose
Stores the logged-in user's context (organization name, account type, user name,
role) on each chat thread so the Telegram message can include full context about
who is asking for help.

## 1. Schema Changes
- chat_threads.org_name text — the organization name at time of thread creation
- chat_threads.org_type text — 'course_center' | 'private_school' | 'platform_admin'
- chat_threads.user_name text — the user's full name
- chat_threads.user_role text — the user's role (admin/member) — nullable for now
- chat_threads.user_id uuid — the auth user id (nullable, for anonymous visitors)

## 2. Security
No RLS policy changes needed — existing policies already allow INSERT/SELECT.
*/

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'chat_threads' AND column_name = 'org_name') THEN
    ALTER TABLE chat_threads ADD COLUMN org_name text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'chat_threads' AND column_name = 'org_type') THEN
    ALTER TABLE chat_threads ADD COLUMN org_type text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'chat_threads' AND column_name = 'user_name') THEN
    ALTER TABLE chat_threads ADD COLUMN user_name text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'chat_threads' AND column_name = 'user_role') THEN
    ALTER TABLE chat_threads ADD COLUMN user_role text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'chat_threads' AND column_name = 'user_id') THEN
    ALTER TABLE chat_threads ADD COLUMN user_id uuid;
  END IF;
END $$;
