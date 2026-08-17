/*
# Education Center CRM — Core Schema

Creates the full data model for an education center CRM with student management,
course offerings, enrollments, a monthly payment control system, and expense tracking.

## 1. New Tables

### `students`
- `id` (uuid, primary key)
- `first_name` (text) — student's first name
- `last_name` (text) — student's last name
- `email` (text) — contact email (nullable)
- `phone` (text) — phone number (nullable)
- `date_of_birth` (date) — birth date (nullable)
- `gender` (text) — "male" / "female" / "other" (nullable)
- `address` (text) — home address (nullable)
- `guardian_name` (text) — parent/guardian name (nullable)
- `guardian_phone` (text) — parent/guardian phone (nullable)
- `status` (text) — "active" / "inactive" / "graduated", default "active"
- `notes` (text) — free-form notes (nullable)
- `created_at` (timestamptz)

### `courses`
- `id` (uuid, primary key)
- `name` (text) — course name
- `description` (text) — what the course covers (nullable)
- `level` (text) — "beginner" / "intermediate" / "advanced" (nullable)
- `teacher_name` (text) — instructor name (nullable)
- `schedule` (text) — e.g. "Mon/Wed 10:00–11:30" (nullable)
- `capacity` (integer) — max students (nullable)
- `monthly_fee` (numeric) — monthly tuition fee
- `start_date` (date) — course start (nullable)
- `end_date` (date) — course end (nullable)
- `is_active` (boolean) — whether the course is currently offered, default true
- `created_at` (timestamptz)

### `enrollments`
- `id` (uuid, primary key)
- `student_id` (uuid, FK → students.id)
- `course_id` (uuid, FK → courses.id)
- `enrollment_date` (date) — when the student joined
- `status` (text) — "active" / "completed" / "withdrawn", default "active"
- `created_at` (timestamptz)
- UNIQUE constraint on (student_id, course_id) to prevent duplicate enrollments

### `payments`
The monthly payment control system. Each row = one student's payment for one course in one billing month.
- `id` (uuid, primary key)
- `student_id` (uuid, FK → students.id)
- `course_id` (uuid, FK → courses.id)
- `amount` (numeric) — amount charged
- `amount_paid` (numeric) — amount actually paid (default 0)
- `billing_month` (date) — the 1st of the month being billed (e.g. 2026-08-01)
- `due_date` (date) — when payment is due (nullable)
- `status` (text) — "pending" / "partial" / "paid" / "overdue", default "pending"
- `payment_method` (text) — "cash" / "card" / "transfer" / "other" (nullable)
- `paid_at` (timestamptz) — when fully paid (nullable)
- `notes` (text) — optional notes (nullable)
- `created_at` (timestamptz)

### `expenses`
Tracks center expenses for the finance system.
- `id` (uuid, primary key)
- `category` (text) — e.g. "rent" / "salaries" / "supplies" / "utilities" / "marketing" / "other"
- `description` (text) — what the expense was for
- `amount` (numeric) — expense amount
- `expense_date` (date) — when it was incurred
- `vendor` (text) — who was paid (nullable)
- `created_at` (timestamptz)

## 2. Security
- RLS enabled on every table.
- This is a single-tenant app with no sign-in screen, so all policies use `TO anon, authenticated`
  with `USING (true)` / `WITH CHECK (true)` — the data is intentionally shared within the center.

## 3. Indexes
- `enrollments` by student and course for fast lookups.
- `payments` by student, course, and billing_month for the monthly payment dashboard.
- `expenses` by expense_date for finance reports.
*/

-- Students
CREATE TABLE IF NOT EXISTS students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text,
  phone text,
  date_of_birth date,
  gender text CHECK (gender IN ('male', 'female', 'other')),
  address text,
  guardian_name text,
  guardian_phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'graduated')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_students" ON students;
CREATE POLICY "anon_select_students" ON students FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_students" ON students;
CREATE POLICY "anon_insert_students" ON students FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_students" ON students;
CREATE POLICY "anon_update_students" ON students FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_students" ON students;
CREATE POLICY "anon_delete_students" ON students FOR DELETE TO anon, authenticated USING (true);

-- Courses
CREATE TABLE IF NOT EXISTS courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  level text CHECK (level IN ('beginner', 'intermediate', 'advanced')),
  teacher_name text,
  schedule text,
  capacity integer,
  monthly_fee numeric(10,2) NOT NULL DEFAULT 0,
  start_date date,
  end_date date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_courses" ON courses;
CREATE POLICY "anon_select_courses" ON courses FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_courses" ON courses;
CREATE POLICY "anon_insert_courses" ON courses FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_courses" ON courses;
CREATE POLICY "anon_update_courses" ON courses FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_courses" ON courses;
CREATE POLICY "anon_delete_courses" ON courses FOR DELETE TO anon, authenticated USING (true);

-- Enrollments
CREATE TABLE IF NOT EXISTS enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  enrollment_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, course_id)
);
ALTER TABLE enrollments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_enrollments" ON enrollments;
CREATE POLICY "anon_select_enrollments" ON enrollments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_enrollments" ON enrollments;
CREATE POLICY "anon_insert_enrollments" ON enrollments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_enrollments" ON enrollments;
CREATE POLICY "anon_update_enrollments" ON enrollments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_enrollments" ON enrollments;
CREATE POLICY "anon_delete_enrollments" ON enrollments FOR DELETE TO anon, authenticated USING (true);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course ON enrollments(course_id);

-- Payments
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL DEFAULT 0,
  amount_paid numeric(10,2) NOT NULL DEFAULT 0,
  billing_month date NOT NULL,
  due_date date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'overdue')),
  payment_method text CHECK (payment_method IN ('cash', 'card', 'transfer', 'other')),
  paid_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_payments" ON payments;
CREATE POLICY "anon_select_payments" ON payments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_payments" ON payments;
CREATE POLICY "anon_insert_payments" ON payments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_payments" ON payments;
CREATE POLICY "anon_update_payments" ON payments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_payments" ON payments;
CREATE POLICY "anon_delete_payments" ON payments FOR DELETE TO anon, authenticated USING (true);
CREATE INDEX IF NOT EXISTS idx_payments_student ON payments(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_course ON payments(course_id);
CREATE INDEX IF NOT EXISTS idx_payments_billing_month ON payments(billing_month);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

-- Expenses
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL DEFAULT 'other' CHECK (category IN ('rent', 'salaries', 'supplies', 'utilities', 'marketing', 'other')),
  description text NOT NULL,
  amount numeric(10,2) NOT NULL DEFAULT 0,
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  vendor text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_expenses" ON expenses;
CREATE POLICY "anon_select_expenses" ON expenses FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_expenses" ON expenses;
CREATE POLICY "anon_insert_expenses" ON expenses FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_expenses" ON expenses;
CREATE POLICY "anon_update_expenses" ON expenses FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_expenses" ON expenses;
CREATE POLICY "anon_delete_expenses" ON expenses FOR DELETE TO anon, authenticated USING (true);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category);
