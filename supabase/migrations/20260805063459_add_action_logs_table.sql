/*
# Add Action Logs Table

## 1. New Table

### `action_logs`
Tracks user actions across the CRM — who did what, when, and to which record.
- `id` (uuid, primary key)
- `entity_type` (text) — "student" / "course" / "payment" / "expense" / "enrollment"
- `entity_id` (uuid, nullable) — the ID of the affected record
- `entity_name` (text, nullable) — a human-readable label for the affected record (e.g. student name, course name)
- `action` (text) — "created" / "updated" / "deleted" / "payment_recorded" / "enrolled" / "withdrawn" / "bill_generated" / "marked_paid"
- `description` (text) — a human-readable summary of what happened
- `created_at` (timestamptz)

## 2. Security
- RLS enabled, single-tenant app: `TO anon, authenticated` with `USING (true)` / `WITH CHECK (true)`.
*/

CREATE TABLE IF NOT EXISTS action_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid,
  entity_name text,
  action text NOT NULL,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE action_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_action_logs" ON action_logs;
CREATE POLICY "anon_select_action_logs" ON action_logs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_action_logs" ON action_logs;
CREATE POLICY "anon_insert_action_logs" ON action_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_action_logs" ON action_logs;
CREATE POLICY "anon_update_action_logs" ON action_logs FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_action_logs" ON action_logs;
CREATE POLICY "anon_delete_action_logs" ON action_logs FOR DELETE TO anon, authenticated USING (true);
CREATE INDEX IF NOT EXISTS idx_action_logs_entity ON action_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_action_logs_created ON action_logs(created_at DESC);
