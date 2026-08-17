/*
# Add phone column to profiles and platform_admins

## Purpose
Switches the login system from email-based to phone-number-based. The phone
number is the user-facing login identifier. Internally, Supabase Auth still
uses an email field (formatted as {phone}@educenter.app), but users only ever
see and enter their phone number.

## 1. Schema Changes
- `profiles.phone` (text, nullable) — the user's phone number, for display.
- `platform_admins.phone` (text, nullable) — the admin's phone number, for display.

## 2. Security
- No RLS policy changes needed. Existing policies already allow users to
  update their own profile row.
*/

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'phone') THEN
    ALTER TABLE profiles ADD COLUMN phone text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'platform_admins' AND column_name = 'phone') THEN
    ALTER TABLE platform_admins ADD COLUMN phone text;
  END IF;
END $$;
