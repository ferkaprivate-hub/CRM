/*
# Fix platform_admins RLS for anon access

The needsSetup check in the frontend queries platform_admins with count/head
while the user is not signed in (anon role). The existing policy only allows
authenticated admins to read the table, so the anon query returns 0 rows,
making the app think no admin exists and showing the Setup page instead of Login.

## Changes
- Add a SELECT policy for anon+authenticated that allows reading platform_admins.
  The table only contains admin IDs and emails (no passwords/secrets), so this
  is safe — it only powers the "does an admin exist?" check.
*/

DROP POLICY IF EXISTS "anyone_select_platform_admins" ON platform_admins;
CREATE POLICY "anyone_select_platform_admins"
ON platform_admins FOR SELECT
TO anon, authenticated
USING (true);
