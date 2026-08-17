/*
# Add individual monthly fee to enrollments + discounts system

## 1. Modified Tables

### `enrollments`
- Added `individual_monthly_fee` (numeric) — per-student monthly fee. Auto-set from
  the course's monthly_fee when a student is enrolled, but can be changed per student.

## 2. New Tables

### `discounts`
Catalog of discount definitions (managed in Settings > Discounts).
- `id`, `name`, `description`, `type` ('amount' | 'percent'), `value`, `is_active`, `created_at`

### `student_discounts`
Applies a discount to a student in a specific group.
- `id`, `student_id`, `course_id`, `discount_id`, `apply_to` ('all_months' | 'specific_month'),
  `target_month` (nullable, used when apply_to = 'specific_month'), `created_at`

## 3. Security
- RLS enabled on both new tables. Single-tenant app: TO anon, authenticated with USING(true).
*/

-- Add individual_monthly_fee to enrollments
ALTER TABLE enrollments
  ADD COLUMN IF NOT EXISTS individual_monthly_fee numeric(10,2) NOT NULL DEFAULT 0;

-- Discounts catalog table
CREATE TABLE IF NOT EXISTS discounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  type text NOT NULL DEFAULT 'amount' CHECK (type IN ('amount', 'percent')),
  value numeric(10,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE discounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_discounts" ON discounts;
CREATE POLICY "anon_select_discounts" ON discounts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_discounts" ON discounts;
CREATE POLICY "anon_insert_discounts" ON discounts FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_discounts" ON discounts;
CREATE POLICY "anon_update_discounts" ON discounts FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_discounts" ON discounts;
CREATE POLICY "anon_delete_discounts" ON discounts FOR DELETE TO anon, authenticated USING (true);

-- Student discounts (applies a discount to a student in a group)
CREATE TABLE IF NOT EXISTS student_discounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  discount_id uuid NOT NULL REFERENCES discounts(id) ON DELETE CASCADE,
  apply_to text NOT NULL DEFAULT 'all_months' CHECK (apply_to IN ('all_months', 'specific_month')),
  target_month date,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE student_discounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_student_discounts" ON student_discounts;
CREATE POLICY "anon_select_student_discounts" ON student_discounts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_student_discounts" ON student_discounts;
CREATE POLICY "anon_insert_student_discounts" ON student_discounts FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_student_discounts" ON student_discounts;
CREATE POLICY "anon_update_student_discounts" ON student_discounts FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_student_discounts" ON student_discounts;
CREATE POLICY "anon_delete_student_discounts" ON student_discounts FOR DELETE TO anon, authenticated USING (true);
CREATE INDEX IF NOT EXISTS idx_student_discounts_student_course ON student_discounts(student_id, course_id);
