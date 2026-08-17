/*
# Add Offices, Settings, and Office Scoping

## 1. New Tables

### `offices`
Represents physical center locations / branches. Students and groups belong to an office.
- `id` (uuid, primary key)
- `name` (text) — office name (e.g. "Tashkent Branch", "Samarkand Center")
- `address` (text, nullable) — office address
- `phone` (text, nullable) — contact phone
- `is_active` (boolean, default true)
- `created_at` (timestamptz)

### `settings`
A single-row key-value table for global CRM settings (payment methods, group levels, etc.).
- `id` (int, primary key, always 1)
- `payment_methods` (jsonb) — array of strings like ["cash","card","bank","transfer"]
- `group_levels` (jsonb) — array of strings like ["beginner","intermediate","advanced"]
- `updated_at` (timestamptz)

## 2. Modified Tables

### `students`
- Added `office_id` (uuid, nullable, FK → offices.id ON DELETE SET NULL)

### `courses`
- Added `office_id` (uuid, nullable, FK → offices.id ON DELETE SET NULL)

## 3. Security
- RLS enabled on `offices` and `settings`.
- Single-tenant app: `TO anon, authenticated` with `USING (true)` / `WITH CHECK (true)`.

## 4. Important Notes
- The `settings` table is seeded with default payment methods and group levels.
- Offices are seeded with a default "Main Office" so the app works out of the box.
*/

-- Offices table
CREATE TABLE IF NOT EXISTS offices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  address text,
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE offices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_offices" ON offices;
CREATE POLICY "anon_select_offices" ON offices FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_offices" ON offices;
CREATE POLICY "anon_insert_offices" ON offices FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_offices" ON offices;
CREATE POLICY "anon_update_offices" ON offices FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_offices" ON offices;
CREATE POLICY "anon_delete_offices" ON offices FOR DELETE TO anon, authenticated USING (true);

-- Settings table (single-row key-value)
CREATE TABLE IF NOT EXISTS settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  payment_methods jsonb NOT NULL DEFAULT '["cash","card","bank","transfer"]'::jsonb,
  group_levels jsonb NOT NULL DEFAULT '["beginner","intermediate","advanced"]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_settings" ON settings;
CREATE POLICY "anon_select_settings" ON settings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_settings" ON settings;
CREATE POLICY "anon_insert_settings" ON settings FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_settings" ON settings;
CREATE POLICY "anon_update_settings" ON settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- Add office_id to students
ALTER TABLE students ADD COLUMN IF NOT EXISTS office_id uuid REFERENCES offices(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_students_office ON students(office_id);

-- Add office_id to courses
ALTER TABLE courses ADD COLUMN IF NOT EXISTS office_id uuid REFERENCES offices(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_courses_office ON courses(office_id);

-- Seed default settings row
INSERT INTO settings (id, payment_methods, group_levels)
VALUES (1, '["cash","card","bank","transfer"]'::jsonb, '["beginner","intermediate","advanced"]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Seed default office
INSERT INTO offices (name, address, is_active)
VALUES ('Main Office', null, true)
ON CONFLICT DO NOTHING;
