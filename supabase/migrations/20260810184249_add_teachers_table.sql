/*
# Add Teachers table and link courses to teachers

## 1. New Table: `teachers`
- `id` (uuid, primary key)
- `first_name` (text, not null) — teacher's first name
- `last_name` (text, not null) — teacher's last name
- `email` (text, nullable) — contact email
- `phone` (text, nullable) — phone number
- `subject` (text, nullable) — subject/specialty (e.g. "Math", "English")
- `status` (text, not null, default "active") — "active" / "inactive"
- `notes` (text, nullable) — free-form notes
- `created_at` (timestamptz)

## 2. Modified Table: `courses`
- Added `teacher_id` (uuid, nullable) — foreign key to `teachers.id`, ON DELETE SET NULL.
  The existing `teacher_name` text column is kept for backward compatibility; the app will
  now use `teacher_id` to reference a teacher record. `teacher_name` will be synced to the
  teacher's full name on save so existing display logic still works.

## 3. Security
- RLS enabled on `teachers`.
- Single-tenant app (no sign-in), so all policies use `TO anon, authenticated` with
  `USING (true)` / `WITH CHECK (true)` — the data is intentionally shared within the center.

## 4. Notes
- The `teacher_id` FK uses `ON DELETE SET NULL` so deleting a teacher does not delete their groups.
- An index on `courses.teacher_id` is added for lookup performance.
*/

CREATE TABLE IF NOT EXISTS teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text,
  phone text,
  subject text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE teachers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_teachers" ON teachers;
CREATE POLICY "anon_select_teachers" ON teachers FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_teachers" ON teachers;
CREATE POLICY "anon_insert_teachers" ON teachers FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_teachers" ON teachers;
CREATE POLICY "anon_update_teachers" ON teachers FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_teachers" ON teachers;
CREATE POLICY "anon_delete_teachers" ON teachers FOR DELETE TO anon, authenticated USING (true);

-- Add teacher_id column to courses if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'courses' AND column_name = 'teacher_id') THEN
    ALTER TABLE courses ADD COLUMN teacher_id uuid REFERENCES teachers(id) ON DELETE SET NULL;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_courses_teacher ON courses(teacher_id);
