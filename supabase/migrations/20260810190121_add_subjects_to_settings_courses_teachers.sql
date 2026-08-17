/*
# Add Subjects list to Settings, subject to courses, subjects array to teachers

## 1. Modified Table: `settings`
- Added `subjects` (text[], default '{}') — list of subject names managed in Settings,
  available as options when creating/editing groups and teachers.

## 2. Modified Table: `courses`
- Added `subject` (text, nullable) — the subject of a group, chosen from the Settings subjects list.
  The existing `level` column is kept for backward compatibility but the app will now use `subject`.

## 3. Modified Table: `teachers`
- Added `subjects` (text[], default '{}') — array of subjects a teacher can teach,
  chosen from the Settings subjects list. The existing `subject` text column is kept for
  backward compatibility; the app will now use `subjects[]`.

## 4. Security
- No new tables. Existing RLS policies on `settings`, `courses`, and `teachers` cover the new columns.

## 5. Notes
- All new columns are nullable/defaulted so existing rows are unaffected.
- The app filters the teacher dropdown in the group form by matching the group's chosen subject
  against the teacher's `subjects` array.
*/

-- Add subjects array to settings
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'settings' AND column_name = 'subjects') THEN
    ALTER TABLE settings ADD COLUMN subjects text[] NOT NULL DEFAULT '{}';
  END IF;
END
$$;

-- Add subject column to courses
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'courses' AND column_name = 'subject') THEN
    ALTER TABLE courses ADD COLUMN subject text;
  END IF;
END
$$;

-- Add subjects array to teachers
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'teachers' AND column_name = 'subjects') THEN
    ALTER TABLE teachers ADD COLUMN subjects text[] NOT NULL DEFAULT '{}';
  END IF;
END
$$;
