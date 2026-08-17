/*
# Multi-tenant platform: organizations, registration requests, profiles, analytics, admins

## Purpose
Transforms the app into a registerable platform with two organization types:
"private_school" and "course_center". Users register via a public form; the platform
admin reviews requests and creates accounts manually. Each organization's data is
isolated by org_id. The existing course-center CRM data is migrated to be org-scoped.

## 1. New Tables
### `organizations` — id, name, type (private_school|course_center), phone, status, created_at
### `registration_requests` — id, org_type, full_name, phone, position, org_name, status, email, temp_password, organization_id, created_at, reviewed_at
### `profiles` — id (FK auth.users), organization_id, full_name, position, role, created_at
### `page_visits` — id, visited_at, path, visitor_hash
### `platform_admins` — id (FK auth.users), email, created_at

## 2. Modified Tables
- offices, students, courses, payments, expenses, teachers, action_logs, settings: added nullable organization_id

## 3. Security
- RLS on all new tables. registration_requests: public INSERT, admin-only SELECT/UPDATE.
- organizations: admin full CRUD, users read own. profiles: users read/update own, admin read all.
- page_visits: public INSERT, admin-only SELECT. platform_admins: admin-only.
- Existing tables: org-scoped policies using current_user_org_id() and is_platform_admin().
- Helper functions: current_user_org_id(), is_platform_admin() (SECURITY DEFINER).

## 4. Notes
- Existing data preserved; org_id columns nullable.
- Idempotent: safe to re-run.
*/

-- ============================================================
-- TABLES FIRST (functions reference them)
-- ============================================================
CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('private_school', 'course_center')),
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS registration_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_type text NOT NULL CHECK (org_type IN ('private_school', 'course_center')),
  full_name text NOT NULL,
  phone text NOT NULL,
  position text NOT NULL,
  org_name text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  email text,
  temp_password text,
  organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  position text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS page_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visited_at timestamptz NOT NULL DEFAULT now(),
  path text NOT NULL,
  visitor_hash text
);

CREATE TABLE IF NOT EXISTS platform_admins (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- HELPER FUNCTIONS (now tables exist)
-- ============================================================
CREATE OR REPLACE FUNCTION current_user_org_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT organization_id FROM profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM platform_admins WHERE id = auth.uid());
$$;

-- ============================================================
-- ENABLE RLS + POLICIES ON NEW TABLES
-- ============================================================
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_all_organizations" ON organizations;
CREATE POLICY "admin_all_organizations" ON organizations FOR ALL
  TO authenticated USING (is_platform_admin()) WITH CHECK (is_platform_admin());
DROP POLICY IF EXISTS "users_read_own_org" ON organizations;
CREATE POLICY "users_read_own_org" ON organizations FOR SELECT
  TO authenticated USING (id = current_user_org_id());

ALTER TABLE registration_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_insert_requests" ON registration_requests;
CREATE POLICY "anon_insert_requests" ON registration_requests FOR INSERT
  TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "admin_select_requests" ON registration_requests;
CREATE POLICY "admin_select_requests" ON registration_requests FOR SELECT
  TO authenticated USING (is_platform_admin());
DROP POLICY IF EXISTS "admin_update_requests" ON registration_requests;
CREATE POLICY "admin_update_requests" ON registration_requests FOR UPDATE
  TO authenticated USING (is_platform_admin()) WITH CHECK (is_platform_admin());

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "users_select_own_profile" ON profiles;
CREATE POLICY "users_select_own_profile" ON profiles FOR SELECT
  TO authenticated USING (auth.uid() = id OR is_platform_admin());
DROP POLICY IF EXISTS "users_update_own_profile" ON profiles;
CREATE POLICY "users_update_own_profile" ON profiles FOR UPDATE
  TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

ALTER TABLE page_visits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_insert_visits" ON page_visits;
CREATE POLICY "anon_insert_visits" ON page_visits FOR INSERT
  TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "admin_select_visits" ON page_visits;
CREATE POLICY "admin_select_visits" ON page_visits FOR SELECT
  TO authenticated USING (is_platform_admin());

ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_all_platform_admins" ON platform_admins;
CREATE POLICY "admin_all_platform_admins" ON platform_admins FOR ALL
  TO authenticated USING (is_platform_admin()) WITH CHECK (is_platform_admin());

-- ============================================================
-- ADD organization_id TO EXISTING TABLES
-- ============================================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'offices' AND column_name = 'organization_id') THEN
    ALTER TABLE offices ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'students' AND column_name = 'organization_id') THEN
    ALTER TABLE students ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'courses' AND column_name = 'organization_id') THEN
    ALTER TABLE courses ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'payments' AND column_name = 'organization_id') THEN
    ALTER TABLE payments ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'organization_id') THEN
    ALTER TABLE expenses ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'teachers' AND column_name = 'organization_id') THEN
    ALTER TABLE teachers ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'action_logs' AND column_name = 'organization_id') THEN
    ALTER TABLE action_logs ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'settings' AND column_name = 'organization_id') THEN
    ALTER TABLE settings ADD COLUMN organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ============================================================
-- RLS POLICIES FOR EXISTING TABLES (org-scoped)
-- ============================================================
-- offices
DROP POLICY IF EXISTS "anon_select_offices" ON offices;
DROP POLICY IF EXISTS "anon_insert_offices" ON offices;
DROP POLICY IF EXISTS "anon_update_offices" ON offices;
DROP POLICY IF EXISTS "anon_delete_offices" ON offices;
DROP POLICY IF EXISTS "org_select_offices" ON offices;
CREATE POLICY "org_select_offices" ON offices FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_offices" ON offices;
CREATE POLICY "org_insert_offices" ON offices FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_offices" ON offices;
CREATE POLICY "org_update_offices" ON offices FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_offices" ON offices;
CREATE POLICY "org_delete_offices" ON offices FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- students
DROP POLICY IF EXISTS "anon_select_students" ON students;
DROP POLICY IF EXISTS "anon_insert_students" ON students;
DROP POLICY IF EXISTS "anon_update_students" ON students;
DROP POLICY IF EXISTS "anon_delete_students" ON students;
DROP POLICY IF EXISTS "org_select_students" ON students;
CREATE POLICY "org_select_students" ON students FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_students" ON students;
CREATE POLICY "org_insert_students" ON students FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_students" ON students;
CREATE POLICY "org_update_students" ON students FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_students" ON students;
CREATE POLICY "org_delete_students" ON students FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- courses
DROP POLICY IF EXISTS "anon_select_courses" ON courses;
DROP POLICY IF EXISTS "anon_insert_courses" ON courses;
DROP POLICY IF EXISTS "anon_update_courses" ON courses;
DROP POLICY IF EXISTS "anon_delete_courses" ON courses;
DROP POLICY IF EXISTS "org_select_courses" ON courses;
CREATE POLICY "org_select_courses" ON courses FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_courses" ON courses;
CREATE POLICY "org_insert_courses" ON courses FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_courses" ON courses;
CREATE POLICY "org_update_courses" ON courses FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_courses" ON courses;
CREATE POLICY "org_delete_courses" ON courses FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- payments
DROP POLICY IF EXISTS "anon_select_payments" ON payments;
DROP POLICY IF EXISTS "anon_insert_payments" ON payments;
DROP POLICY IF EXISTS "anon_update_payments" ON payments;
DROP POLICY IF EXISTS "anon_delete_payments" ON payments;
DROP POLICY IF EXISTS "org_select_payments" ON payments;
CREATE POLICY "org_select_payments" ON payments FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_payments" ON payments;
CREATE POLICY "org_insert_payments" ON payments FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_payments" ON payments;
CREATE POLICY "org_update_payments" ON payments FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_payments" ON payments;
CREATE POLICY "org_delete_payments" ON payments FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- expenses
DROP POLICY IF EXISTS "anon_select_expenses" ON expenses;
DROP POLICY IF EXISTS "anon_insert_expenses" ON expenses;
DROP POLICY IF EXISTS "anon_update_expenses" ON expenses;
DROP POLICY IF EXISTS "anon_delete_expenses" ON expenses;
DROP POLICY IF EXISTS "org_select_expenses" ON expenses;
CREATE POLICY "org_select_expenses" ON expenses FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_expenses" ON expenses;
CREATE POLICY "org_insert_expenses" ON expenses FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_expenses" ON expenses;
CREATE POLICY "org_update_expenses" ON expenses FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_expenses" ON expenses;
CREATE POLICY "org_delete_expenses" ON expenses FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- teachers
DROP POLICY IF EXISTS "anon_select_teachers" ON teachers;
DROP POLICY IF EXISTS "anon_insert_teachers" ON teachers;
DROP POLICY IF EXISTS "anon_update_teachers" ON teachers;
DROP POLICY IF EXISTS "anon_delete_teachers" ON teachers;
DROP POLICY IF EXISTS "org_select_teachers" ON teachers;
CREATE POLICY "org_select_teachers" ON teachers FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_teachers" ON teachers;
CREATE POLICY "org_insert_teachers" ON teachers FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_teachers" ON teachers;
CREATE POLICY "org_update_teachers" ON teachers FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_teachers" ON teachers;
CREATE POLICY "org_delete_teachers" ON teachers FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- action_logs
DROP POLICY IF EXISTS "anon_select_action_logs" ON action_logs;
DROP POLICY IF EXISTS "anon_insert_action_logs" ON action_logs;
DROP POLICY IF EXISTS "anon_update_action_logs" ON action_logs;
DROP POLICY IF EXISTS "anon_delete_action_logs" ON action_logs;
DROP POLICY IF EXISTS "org_select_action_logs" ON action_logs;
CREATE POLICY "org_select_action_logs" ON action_logs FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_action_logs" ON action_logs;
CREATE POLICY "org_insert_action_logs" ON action_logs FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_action_logs" ON action_logs;
CREATE POLICY "org_update_action_logs" ON action_logs FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_action_logs" ON action_logs;
CREATE POLICY "org_delete_action_logs" ON action_logs FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- settings
DROP POLICY IF EXISTS "anon_select_settings" ON settings;
DROP POLICY IF EXISTS "anon_insert_settings" ON settings;
DROP POLICY IF EXISTS "anon_update_settings" ON settings;
DROP POLICY IF EXISTS "anon_delete_settings" ON settings;
DROP POLICY IF EXISTS "org_select_settings" ON settings;
CREATE POLICY "org_select_settings" ON settings FOR SELECT TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_insert_settings" ON settings;
CREATE POLICY "org_insert_settings" ON settings FOR INSERT TO authenticated WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_update_settings" ON settings;
CREATE POLICY "org_update_settings" ON settings FOR UPDATE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin()) WITH CHECK (organization_id = current_user_org_id() OR is_platform_admin());
DROP POLICY IF EXISTS "org_delete_settings" ON settings;
CREATE POLICY "org_delete_settings" ON settings FOR DELETE TO authenticated USING (organization_id = current_user_org_id() OR is_platform_admin());

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_students_org ON students(organization_id);
CREATE INDEX IF NOT EXISTS idx_courses_org ON courses(organization_id);
CREATE INDEX IF NOT EXISTS idx_payments_org ON payments(organization_id);
CREATE INDEX IF NOT EXISTS idx_expenses_org ON expenses(organization_id);
CREATE INDEX IF NOT EXISTS idx_teachers_org ON teachers(organization_id);
CREATE INDEX IF NOT EXISTS idx_offices_org ON offices(organization_id);
CREATE INDEX IF NOT EXISTS idx_settings_org ON settings(organization_id);
CREATE INDEX IF NOT EXISTS idx_page_visits_visited_at ON page_visits(visited_at);
CREATE INDEX IF NOT EXISTS idx_reg_requests_status ON registration_requests(status);
