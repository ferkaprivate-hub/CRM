# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Vite dev server
npm run build      # production build
npm run preview    # serve the production build
npm run lint       # ESLint over the repo
npm run typecheck  # tsc --noEmit -p tsconfig.app.json
```

There is no test runner configured. Before finishing a change, run `npm run typecheck` and `npm run lint`.

Supabase migrations in `supabase/migrations/` and edge functions in `supabase/functions/` are applied against a hosted Supabase project (no local Supabase stack / `config.toml`). Migrations are written to be **idempotent and re-runnable** (guarded `CREATE TABLE IF NOT EXISTS`, `DO $$ ... information_schema` column checks, `DROP POLICY IF EXISTS` before `CREATE POLICY`). Follow that style for any new migration.

## Environment

`.env` (gitignored) holds `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Edge functions read `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optional `SMS_*` / Telegram vars from the Supabase function environment.

## Architecture

Single-page React 18 + TypeScript + Vite + Tailwind app. No router — navigation is state in [src/App.tsx](src/App.tsx) (`page` + detail-id state) and [src/components/Layout.tsx](src/components/Layout.tsx). Icons are `lucide-react` only. Import with the `@/` alias (maps to `src/`); do not use deep relative paths. Bolt project (`.bolt/prompt` has the original design brief).

### Multi-tenant model

The app is a registerable platform with three actor kinds, branched in `AppContent` in [src/App.tsx](src/App.tsx):

1. **Platform admin** (`platform_admins` row) → [src/pages/AdminDashboard.tsx](src/pages/AdminDashboard.tsx). Reviews `registration_requests` and approves them via the `approve-registration` edge function, which creates the `organizations` row, the auth user, the `profiles` row (role `admin`), and default `settings`.
2. **Organization user** (`profiles` row with `organization_id`) → the CRM. `organization.type === 'private_school'` currently renders a placeholder ([src/pages/PrivateSchool.tsx](src/pages/PrivateSchool.tsx)); `course_center` gets the full CRM (`Dashboard`, `Students`, `Teachers`, `Staff`, `Courses`/"Groups", `Payments`, `Debtors`, `Expenses`, `Settings`).
3. **Unauthenticated** → `Setup` (only when zero platform admins exist), `Login`, or `Register`.

**Data isolation is enforced two ways and you must maintain both:**
- **RLS** on every domain table via `current_user_org_id()` / `is_platform_admin()` SECURITY DEFINER helpers (see [supabase/migrations/20260810195847_add_multi_tenant_platform.sql](supabase/migrations/20260810195847_add_multi_tenant_platform.sql)).
- **Client-side**: every query filters `.eq('organization_id', organization?.id)` and every insert sets `organization_id: organization?.id`. `organization` comes from `useAuth()`.

### Auth

[src/lib/auth.tsx](src/lib/auth.tsx) — `AuthProvider` / `useAuth()` expose `{ session, profile, organization, isAdmin, loading, signOut, refresh }`. On session change it loads the profile joined to `organizations` and checks `platform_admins` in parallel.

Login is **phone-first**: users have no real email. [src/lib/phone.ts](src/lib/phone.ts) `phoneToEmail()` turns digits into `<digits>@educenter.app`, which is the actual Supabase auth email. [src/pages/Login.tsx](src/pages/Login.tsx) accepts either a phone or a literal email. The same `phoneToEmail` logic is duplicated in `approve-registration/index.ts` — keep them in sync.

### Data access patterns

- No global data layer. Each page component holds its own `useState` + `fetchX` async functions calling `supabase.from(...)`, called from a `useEffect(() => { ... }, [])` on mount and re-called after mutations. [src/hooks/useSupabaseQuery.ts](src/hooks/useSupabaseQuery.ts) is a lightweight alternative used in some places.
- **Action log**: after create/update/delete of a domain entity, call `logAction({...})` from [src/lib/logger.ts](src/lib/logger.ts) (writes to `action_logs`). Existing call sites pass `entity_type` / `entity_id` / `entity_name` / `action` / `description` — match their phrasing. Note current call sites do not pass `organization_id`; follow the surrounding code.
- `window.confirm` is used for delete confirmations.

### Payment timeline

[src/lib/paymentTimeline.ts](src/lib/paymentTimeline.ts) is the core finance logic — pure functions, no I/O. `buildPaymentTimeline()` expands an enrollment into a month-by-month array of `MonthEntry` (paid / partial / unpaid / overdue / upcoming / not_enrolled), applying `student_discounts` (percent or fixed amount, all-months or a specific month) against `individual_monthly_fee` (falls back to `course.monthly_fee`). `summarizeTimeline()` aggregates. `Payments`, `Debtors`, and `StudentDetail` build on this. Month keys are `YYYY-MM` strings; use `getMonthKey` from [src/lib/format.ts](src/lib/format.ts).

### Formatting

[src/lib/format.ts](src/lib/format.ts) — `formatCurrency` renders Uzbek so'm (`uz-UZ`, no decimals, `so'm` suffix). Use these helpers rather than inline `Intl` / `toLocaleDateString`.

### Live chat / notifications

[src/components/ChatWidget.tsx](src/components/ChatWidget.tsx) talks to the `telegram-chat` edge function, which bridges `chat_threads` / `chat_messages` to a Telegram group (staff reply in Telegram → written back via webhook). [src/hooks/useNotifications.ts](src/hooks/useNotifications.ts) subscribes to `notifications` via Supabase Realtime (`postgres_changes` filtered by `user_id`); rendered by [src/components/NotificationBell.tsx](src/components/NotificationBell.tsx).

### Shared UI

[src/components/ui.tsx](src/components/ui.tsx) exports `Modal`, `Button`, `Badge`, `Input`, `Select`, `Textarea`, `EmptyState`, `Spinner`, `PageHeader`. Use these for any new screen. Design tone (from `.bolt/prompt`): production-quality, not cookie-cutter; sky-blue accent, slate neutrals.

### Terminology

The UI says "Groups" but the table/type/route is `courses` / `Course`. "Staff" = `profiles` rows (org members); "Teachers" = the separate `teachers` table.
