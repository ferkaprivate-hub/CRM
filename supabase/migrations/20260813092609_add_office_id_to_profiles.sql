/*
# Add office_id to profiles (Staff office assignment)

1. Modified Tables
- `profiles`
  - Added `office_id` (uuid, nullable, FK -> offices.id ON DELETE SET NULL)
  - Allows staff members (profiles) to be assigned to a specific office/branch.

2. Security
- No new tables. RLS already enabled on `profiles`.
- No policy changes needed; existing organization-scoped policies on `profiles` continue to apply.

3. Important Notes
- `office_id` is nullable so existing profiles are not forced into an office.
- An index is added on `office_id` for efficient filtering by office.
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS office_id uuid REFERENCES offices(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_profiles_office ON profiles(office_id);
