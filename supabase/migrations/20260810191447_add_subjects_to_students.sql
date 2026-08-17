/*
# Add subjects array to students

## 1. Modified Table: `students`
- Added `subjects` (text[], default '{}') — array of subjects a student is studying,
  chosen from the Settings subjects list. When a student is assigned to a group,
  that group's subject is automatically added to this array.

## 2. Security
- No new tables. Existing RLS policies on `students` cover the new column.

## 3. Notes
- The new column is nullable/defaulted so existing rows are unaffected.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'students' AND column_name = 'subjects') THEN
    ALTER TABLE students ADD COLUMN subjects text[] NOT NULL DEFAULT '{}';
  END IF;
END
$$;
