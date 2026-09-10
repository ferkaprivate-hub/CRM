# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm install                 # workspace install (pnpm 11 — npm/yarn will not work)
pnpm dev                     # every package in watch mode via turbo
pnpm build | lint | typecheck
pnpm db:up | db:down | db:reset | db:psql

pnpm --filter @edu/api dev              # API alone, on :3000
pnpm --filter @edu/api migration:run    # apply migrations
pnpm --filter @edu/api migration:revert # roll back one
pnpm --filter @edu/api migration:generate src/database/migrations/<Name>
pnpm --filter @edu/api seed             # TWO organizations — see below
pnpm --filter @edu/web dev              # SPA on :5173, proxying /api to :3000
```

There is no test runner. Before finishing a change run `pnpm turbo run build lint typecheck`;
all 15 tasks must pass. Postgres must be up (`pnpm db:up`) for anything touching the API.

## Layout

pnpm workspaces + Turborepo.

| Package | What it is |
|---|---|
| `apps/api` | NestJS + TypeORM. Owns all data access and business logic. |
| `apps/web` | React 18 + Vite SPA. Talks only to `/api`. |
| `packages/contracts` | `@edu/contracts` — wire types, enums, error codes. Zero runtime deps. |
| `packages/core` | `@edu/core` — phone + month helpers shared by both sides. |
| `packages/finance` | `@edu/finance` — the pure billing engine. |
| `packages/tsconfig`, `packages/eslint-config` | shared config |

The three code packages build with **tsup** to `dist`. That is not optional: NestJS
compiles with `tsc`, and consuming raw workspace TypeScript pulls those files under
`rootDir` and corrupts the output layout.

## The rules that matter

**Never inject a raw repository in a service.** Services take `TenantRepositoryFactory`
and call `.forEntity(X)`. The tenant repository injects `organization_id` into every
filter and stamps it on every write. `@InjectRepository` outside `src/database` is a
mistake — the point is that forgetting the filter is not possible, rather than merely
discouraged.

**Four layers enforce tenant isolation**, and all four are load-bearing:
1. `TenantRepository` — scopes reads and writes; its query builder asserts in
   non-production that the WHERE clause still mentions `organization_id`.
2. `OrgScopeSubscriber` — refuses any insert/update/delete naming another tenant.
3. **RLS** — the API connects as `crm_app`, which has neither superuser nor
   `BYPASSRLS`. A query with no `app.org_id` set returns zero rows.
4. Composite `(id, organization_id)` foreign keys — cross-tenant row stitching is
   rejected by the database even as superuser.

**Tenant context is `AsyncLocalStorage`, never `Scope.REQUEST`.** A request-scoped
provider poisons its whole injection subtree and is unusable from the socket gateway,
cron jobs and the TypeORM subscriber — which are exactly the places that need it.

**`TransactionInterceptor` opens one transaction per mutating request** and sets
`app.org_id` on that connection. Anything that escapes to a pooled connection has no
`app.org_id` and RLS will return nothing, so tenant-scoped work must use the manager in
context.

**Pre-tenant lookups use the `admin` DataSource.** `users` is RLS-scoped, but login has
to find someone by phone before their organization is known. `AuthService`,
`RefreshTokenService`, chat and the admin module all connect as `crm_admin`.

**Never write an audit row by hand.** Put `@AuditLog({...})` on the handler. The
interceptor stages it in a per-request buffer that the transaction interceptor flushes
just before COMMIT, so a rolled-back change cannot leave a log claiming it happened.

## Identity

Phone is the username, normalized by `normalizePhone` from `@edu/core` — client and
server must produce byte-identical output, which is why it lives in a shared package.
`901234567`, `998901234567` and `+998 90 123 45 67` all resolve to `+998901234567`.

Org users (`users`) and platform admins (`admins`) are **separate tables**, each owning
its own credentials. Anything referencing "who" carries an `(actorType, actorId)` pair.
An admin token has `orgId: null` and does **not** satisfy org routes.

Access + refresh JWTs live in httpOnly cookies. Refresh rotation is persisted with reuse
detection and a 10-second grace window; the client's single-flight refresh in
`apps/web/src/api/http.ts` is the other half, and both are required — without them a
burst of parallel 401s looks like a stolen-token replay and logs the user out.
`tokenVersion` is the only way to kill a live access token before it expires.

## Money

`@edu/finance` is pure: no clock, no I/O, no locale. "Now" arrives as `currentMonthKey`
from `ClockService`, which derives it from `APP_TIMEZONE` — a UTC server and a Tashkent
browser otherwise disagree about the month for five hours around midnight on the 1st.

Month arithmetic in `@edu/core` is **string math with no `Date` objects**. The
pre-rewrite `lastDayOfMonth` built a local-midnight `Date` and called `toISOString()`,
which rolls back a day east of UTC — every due date was one day early.

- `individualMonthlyFee` is **nullable**; `null` means "use the course fee" and `0` is a
  real full scholarship. Resolve with `??`, never `||`.
- Every `numeric` column uses `NumericTransformer`. Transformers do **not** apply to
  `getRawOne`/`getRawMany`, so wrap every aggregate in `toNumber`.
- `POST /payments/record` decides insert-vs-update itself and takes a row lock
  (`SELECT … FOR UPDATE`). Recording a payment is a read-modify-write; without the lock
  concurrent calls silently discard each other's money while returning 201.
- `payment_method` is validated against the org's `settings.paymentMethods`, not a DB
  CHECK — the vocabulary is per-organization data.

## Seeds and verification

`pnpm --filter @edu/api seed` creates **two** organizations on purpose. A single-tenant
fixture cannot reveal a missing `organization_id` filter, because every row belongs to
the only tenant. Sign in as one org and walk the pages; anything belonging to the other
is a bug. Password for every seeded account: `seed-password-123`.

## Frontend

React Router, TanStack Query, Socket.io. No token is ever in JavaScript — the cookies are
httpOnly, and "am I signed in" is whether `GET /auth/me` succeeds.

Query keys live in `src/queries/keys.ts` with the **filter object always last**, so a
prefix invalidation catches every page and `keepPreviousData` gives flicker-free
pagination.

**Nothing on screen may need a manual reload.** Every write goes through
`useRefresh(KEYS)` with a module-level key list — `FINANCE_KEYS` for anything that
moves money or the roster — never a hand-rolled one-key `invalidateQueries`, because
a payment also changes debtors and the dashboard. Detail panels are one query keyed
`qk.students.detail(id)` / `qk.courses.detail(id)`, deliberately *inside* their
resource family, so the list page's invalidation refreshes the open panel too; a
panel holding its rows in `useState` cannot see an edit made in the list modal
behind it.

`signOut` writes `null` into the session query before dropping the rest of the cache.
`queryClient.clear()` alone does not notify components already observing a query, so
the route guard kept seeing a signed-in user and stayed on the page.

`/` is the public marketing page (`pages/Landing.tsx`), deliberately outside every
route guard so a signed-in customer can still reach it — the header swaps the
sign-in pair for one link into the app. Its copy is the only translated text in
the product, three languages in `pages/Landing.copy.ts`; the CRM behind the login
stays English. The support-bot link and support mailbox are two constants at the
top of `Landing.tsx` and have nothing to do with the per-organization Telegram
integration.

The wire format is camelCase, and relations are flattened (`studentName`, `courseName`)
rather than nested. `CreateXDto` is deliberately not assignable from a response DTO, so
spreading a row back into an update is a compile error rather than a runtime 400.

## Deployment

`eduway.uz`, on a shared host that also serves other projects — **do not touch them**.
**Caddy is the edge, nginx is inside the web container.** The host's shared reverse
proxy is Caddy and must stay Caddy — other projects depend on it. The static bundle
is served by nginx inside the `web` image (`apps/web/nginx.conf`), which is invisible
from outside. The central Caddyfile gets one site block per
environment and reaches containers by **network alias** over the external `caddy_net`
network; nothing publishes a host port, so there is no port bookkeeping to collide
with the other projects.

Two stacks run side by side, separated by `COMPOSE_PROJECT_NAME` and deploy path:
`main` → `eduway-prod`, `test` → `eduway-test`. GitLab CI builds both images, pushes
them to the registry, and deploys over SSH.

**Secrets live only on the server.** `$DEPLOY_PATH/.env` is hand-written per
environment and CI never overwrites it — the deploy job rewrites only three pin
lines (`COMPOSE_PROJECT_NAME`, `API_IMAGE`, `WEB_IMAGE`) with `sed`, leaving
everything else in place. Nothing secret is stored in GitLab. To rotate a secret,
edit `.env` on the server and press the manual `rollout` job, which re-creates the
containers without shipping code. The deploy job refuses to start a stack whose
`.env` lacks `JWT_ACCESS_SECRET` or `ENCRYPTION_KEY`, because those arrive via
`env_file` where compose's own `:?` guards cannot see them.

Migrations run as their own stage before deploy, from compiled output inside the API
image (`npm run migration:run:prod`); the ts-node `migration:run` works only in
development.

Full runbook, including the CI variable list and first-time setup: `deploy/README.md`.

Terminology: the UI says "Groups" but the table/type/route is `courses`/`Course`.
"Staff" are `users` rows; "Teachers" are the separate `teachers` table.
