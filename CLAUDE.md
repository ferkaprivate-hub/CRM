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
pnpm --filter @edu/api check:sessions   # session renewal, against a running API (Identity)
```

Before finishing a change run `pnpm turbo run build lint typecheck`; all 15 tasks must
pass. Postgres must be up (`pnpm db:up`) for anything touching the API. The only tests are
`@edu/finance`'s and `@edu/core`'s, on Node's own runner (`node --test`, no framework, files in
`packages/{finance,core}/test/*.test.mjs` against the built `dist`): `pnpm test` runs them
through turbo after a build, `pnpm --filter @edu/finance test` one package alone. A pure rule
gets a test there, in finance when it is about money and in core otherwise; nothing else has a
runner.

## Layout

pnpm workspaces + Turborepo.

| Package | What it is |
|---|---|
| `apps/api` | NestJS + TypeORM. Owns all data access and business logic. |
| `apps/web` | React 18 + Vite SPA. Talks only to `/api`. |
| `packages/contracts` | `@edu/contracts` — wire types, enums, error codes. Zero runtime deps. |
| `packages/core` | `@edu/core` — phone + month helpers, the grading rules and a centre's lesson type names, shared by both sides. |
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

**Every user-facing API message is a key** in `common/i18n/messages.ts`, with all three
languages. Throw `new ConflictException(msg('enrollment.duplicate'))`; for class-validator
use `{ message: validationMessage(key) }`. `AllExceptionsFilter` answers in the caller's
`Accept-Language`; an unkeyed message (the framework's own) stays specific in English and
falls back to the status's generic sentence in Uzbek and Russian. The approval SMS is
sent in `registration_requests.language`, and its Uzbek text stays plain ASCII so the
SMS remains GSM-7 (one `‘` switches it to UCS-2 and halves the segment length).

**Bad input is a 400, never a 500.** `InputShapePipe` (before `ValidationPipe`) refuses a NUL
character anywhere and a body that is not an object where a DTO is expected; `isDateOnly`
checks the calendar (no 30 February); the Postgres mapper turns numeric overflow, bad
dates, untranslatable characters and over-long text into keyed 400s; and body-parser's own
refusals keep their status (413 for an oversized body).

**Never write an audit row by hand.** Put `@AuditLog({...})` on the handler. The
interceptor stages it in a per-request buffer that the transaction interceptor flushes
just before COMMIT, so a rolled-back change cannot leave a log claiming it happened.
`describe()` returns the English `description` plus `metadata` (amount, month, discount
name); the client rebuilds the sentence in the reader's language with
`describeActivity`, falling back to the stored English for rows without metadata.

## Identity

Phone is the username, normalized by `normalizePhone` from `@edu/core` — client and
server must produce byte-identical output, which is why it lives in a shared package.
`901234567`, `998901234567` and `+998 90 123 45 67` all resolve to `+998901234567`.

Org users (`users`) and platform admins (`admins`) are **separate tables**, each owning
its own credentials. Anything referencing "who" carries an `(actorType, actorId)` pair.
An admin token has `orgId: null` and does **not** satisfy org routes.

**Sign-in protection is two layers** (the owner's decisions of 2026-11-26): the throttler
limits one address (5 a minute), and `LoginPauseService` limits one phone — 10 wrong
passwords for it within 15 minutes pause it for 15 minutes, the right password included,
whatever addresses the guesses come from. It is kept per phone as typed, accounts or not,
so a pause reveals nothing, and in memory like the throttler. A password someone chooses
(`assertSafePassword`) must be 10+ characters and not one repeated character, a plain run
(1234567890, qwertyuiop) or their own phone; generated ones never go through it.
"Sign out everywhere" bumps `tokenVersion` as a password change does, so other devices
stop at once rather than when their access token expires.

**A platform admin token passes only** public routes, its own (`PlatformAdminGuard`) and
the few marked `@AnyActor()` — auth, notifications, chat, uploads. Every other route
refuses it with 403 in `AccessGuard`; it used to slip through and die with a 500 for want
of an organization.

**Contact numbers are not sign-in phones.** A student's and a guardian's number is typed
with `+` and the country code, checked strictly for that country (`parseContactPhone`,
libphonenumber's full metadata, on the server), stored as E.164 and shown spaced for its
country (`formatContactPhone`) — the owner's decision. A number saved before the rule is
kept until someone changes it, so an old record can still be edited.

Access + refresh JWTs live in httpOnly cookies. Refresh rotation is persisted with reuse
detection and a 10-second grace window; the client's single-flight refresh in
`apps/web/src/api/http.ts` is the other half, and both are required — without them a
burst of parallel 401s looks like a stolen-token replay and logs the user out.
**The window is counted from the rotation** (the successor's `created_at`), not from the
presented token's own creation: a real token is always older than ten seconds when it is
used, so until 2026-12-09 two tabs renewing together revoked the whole session.
`pnpm --filter @edu/api check:sessions` (against a running API with the seed) checks both
halves: two renewals 100 ms apart both succeed, and a replay after the window still
revokes the family. `tokenVersion` is the only way to kill a live access token before it
expires.

**Each deployment has its own session cookies** (the owner's decision of 2026-12-09). Test
used to set its cookies on `Domain=eduway.uz` under production's names, so a browser
signed in to both held one session, and signing in, or a refused renewal, on either ended
the other — the owner's "401 when adding a teacher". `COOKIE_NAME_PREFIX` goes before the
access and refresh names (`test_access_token`, `test_refresh_token` on test, which also
sets its cookies on its own host); production has none and keeps its names and domain.
Read them only through `CookieService` (`readAccess`, `readRefresh`,
`readAccessFromHeader` for the socket), never by a literal name. The CSRF cookie keeps the
name `csrf_token`, because the web and mobile clients read it by name, so on test a
browser can send production's beside test's; `CsrfGuard` therefore accepts the header if
it matches **any** `csrf_token` in the raw `Cookie` header, which keeps the check's
meaning (a cross-site page can read none of them).

**A download link is a session for one file, for five minutes** (2026-12-10, for the
Telegram Mini App, whose webview cannot save a file: Telegram or the phone's browser
fetches it, with none of the webview's cookies). `POST /download-links { path }`
(`@AnyUser()`) signs the account (`sub`, `actor`, `orgId`, `ver`) and the one API path
with a key derived from `JWT_ACCESS_SECRET` (`DownloadLinkService`), so a link is never
an access token nor the reverse. `JwtAuthGuard` accepts it as `?dl=` only on GET routes
marked `@DownloadLink()` (the contract files today), only for the address it names, and
in place of the cookie; then it loads the account exactly as for a cookie, so the route's
permission, the tenant and RLS apply, and `tokenVersion` (signing out everywhere) kills
it. A link for any other route is ignored, so it can open nothing the account could not
download itself.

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
- **A payment's month runs from the student's start month to 12 months ahead**, never
  after the group's end, and a payment of 0 is refused (`assertMonthAllowed`). **Editing a
  payment follows recording**: paid can't exceed the amount, and the status is always
  worked out from the amounts (`settle`), never sent — the forms no longer offer it.
- **Nothing that money depends on is deleted** (the owner's decision): a discount students
  hold, a student, group or enrolment with anything paid, a teacher with a schedule (or a
  timetable lesson) that has not ended. Each refusal says what to do instead. The same
  discount can't be given twice on one student and group, and an old enrolment can't be
  brought back while a newer one is active — both used to bill twice.
- **A student is in a group once, whatever arrives at the same moment.** Everything that makes
  an enrolment active (`create`, bringing one back, a move) calls `lockEnrolment` for the
  student and group **before** asking whether he is there; asking first let two clicks enrol
  him twice. No unique index: production may already hold doubles, and it would fail on them.
- **"Is it late" is one function**, `isLate` in `@edu/finance` (`balance.ts`): something is
  still owed and the due date has passed (a month with no due date: its last day). Debtors,
  the dashboard, a student's page, the warnings, the Telegram lists and the payment stops all
  ask it. Never write a second one.
- The dashboard's "overdue" is Debtors' (owed after the due date, every month), not the
  rows whose saved status says so; a partly paid month keeps "partial" past its due date.
- **A student's three sums never come from adding up payment rows**: a month nobody has
  recorded has no row, so a student who had never paid used to owe nothing. `GET
  /payments/balance` (and `balance` on each timeline, `balanceOf`) says: **outstanding** is
  what is late, exactly his line on Debtors → Jami; **paid** is everything handed over, months
  ahead and groups he has left included; **billed** is what has fallen due plus what was paid
  ahead. So billed = paid + outstanding + unpaid one-time − overpaid, and the last two are
  written under the sums when there are any. The foot of Payment History shows the same three.
- **"Expected" counts every student's fee, recorded or not** (the owner's decision of
  2026-12-19): the payment records as they are, plus what the timeline says the months
  without a record cost (`unrecordedFees`). A recorded month counts once, also one of a student
  who has left, so collected does not pass expected only because somebody left; one-time
  payments count. The dashboard asks it for this month, a group's page (`GET
  /payments/group-summary`) for every month up to this one plus later ones already recorded.
  `billedThisMonth`, `/payments/summary` (the Payments cards) and `revenue-trend` are still the
  records alone.
- **An expense may belong to a branch** (`expenses.office_id`, the owner's decision of
  2026-12-19), optional, offered only where the organization has branches. Deleting a branch
  leaves its expenses with none. Expenses → "No office" finds those, to fill them in.
- **A branch on the dashboard is that branch in every number**: the student's own branch for
  students, enrolments, expected, collected, overdue, pending and debts (wherever the group
  is), the group's for groups and the teachers of its running groups, the expense's for
  expenses. What has no branch counts only under "All offices", so the branches and "no
  branch" always add up to it, and the screen says how much of this month's expenses that is.
- A month that costs nothing (a group fee of 0, a full scholarship, a 100% discount) is
  `free` — *To'lov yo'q* — never "unpaid"; it is not a debt and the bot's statistics
  leave it out. A group's "this month" column reads the timeline, not payment rows.
- Debtors counts two ways (the owner's decision): **Oylik** is one billing month; **Jami**
  sums every month per student. **A month is owed only once its due date has passed**
  (the owner's decision of 2026-11-27, replacing "a centre counts from the 1st"): at a
  course centre students "pay, then study", so on the 1st–5th nobody is a debtor for the
  new month (earlier months still owed show as before), in both views, the dashboard, the
  bot and the morning lists alike. A school's Jami counts the same way; its Oylik still
  shows the month before it is due. `GET /debtors` pages by student, never by month, so
  a person's total is never split across pages.
- **A centre student who starts after the 5th owes their first month after their 3rd
  lesson** (`PaymentTimelineService.firstMonthDues` → the engine's `firstMonthDueDate`):
  the group's real lessons from their start (`LessonCalendarService`, a moved lesson on
  its new day), held whether or not they came; a group with no schedule counts its lesson
  days, one with neither falls due on the start day. Owed from the day after. Only the
  first month moves; the rest fall due on the 5th.

**A course centre bills Oylik or Kunlik — one switch for the whole centre**
(`settings.billing_type`, Settings → Funksiyalar; a school is always `monthly`). Oylik is
the whole month whatever day a student starts. Kunlik (`chargeForMonth` in `@edu/finance`)
is the fee ÷ the month's lessons × the lessons the student is there for: from their
start to the day they leave, less each missed lesson marked *to'lanmaydi*. "The month's
lessons" are counted on the group's lesson days (`courses.billing_weekdays`), boxes on
the group form used **only for money** — deliberately not the group's schedules (the
owner's decision, knowing the two can disagree). The form asks for them **whatever the
type**, so a later switch has something to count; a group made before that has none and
bills the whole month even under Kunlik, marked *Dars kunlari tanlanmagan* in its row on
Groups and on its page. A group bills by lessons only when both hold (`BillingTypeService`, which the
loader, the register and payments all ask). A percent discount is taken of that share;
a fixed sum comes off in full. A student who left a group billed by lessons is still
billed up to the day they left, so the loader includes that enrolment; a monthly
group's leavers are not billed, as before.

**Switching is `PUT /settings/billing-type`**, its own permission (`settings.billing`,
centre-only, given to "Full access" but not "Staff member"), never the ordinary settings
PATCH. It works **every recorded month out again, past ones included** (the owner's
decision), at today's fee; each row keeps what was paid, so the difference shows as owed
or overpaid. The screen asks `GET /settings/billing-type/preview` first and shows how
many months will change before the person confirms. Missed lessons keep their default
*to'lanadi*/*to'lanmaydi* under Oylik too, so a switch to Kunlik finds them marked.

**A centre asks for the start date** whenever a student is added to a group (the group
page, the student page and the new-student form), required and empty until typed: it is
where the first month is counted from, so it can't be before the group starts. A school
still enrols from today. Those forms warn when the group is at capacity but still let the
student in (`GroupFullNote`; the owner's decision).

- A centre's fee falls due on the **5th** (`CENTRE_DUE_DAY`) and a month still unpaid
  after it is `overdue`; a school's falls due on the last day and is never marked so.
  The engine takes `dueDay`/`today` as options and stays pure.
- **A centre's monthly payment saved with no due date is due on that month's normal day**
  (the owner's decision of 2026-12-15): the 5th, or after the 3rd lesson in a late starter's
  first month. A date staff typed counts as typed. Worked out when reading, in
  `@edu/finance`'s `timeline.ts`, so Debtors, the Telegram lists, the month's status and the
  stops below all agree; the row keeps its empty date. Schools and one-time payments have no
  such day.
- **A recorded Kunlik month follows its inputs.** A *to'lanmaydi* mark, a student leaving
  or returning, or a fee/lesson-day change rewrites the payment row's `amount`
  (`PaymentTimelineService.recalculate`) and keeps `amount_paid`, so the difference
  shows: still owed, or *ortiqcha to'langan* (`MonthEntry.overpaid`), which staff settle
  by hand. That is why `ck_payments_amounts` no longer requires paid ≤ amount;
  recording a payment still refuses more than is owed.
- When a student joins a centre group, a discount can be given in the same step;
  "apply it to the month they join" is ticked by default, and unticked sets
  `student_discounts.from_month` to the next month.
- `GET /debtors/warnings` is who a centre warns (owed after the due date, per group,
  with `courses.telegram_chat_id`), and the debtors bot posts it every morning — see
  **Telegram bots**.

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

**No list stops at 100 rows.** The API gives at most `MAX_PAGE_SIZE` (100) rows a page,
whatever is asked for, so `pageSize: 500` quietly loses the rest, and a sum over one page is
wrong. Two ways, never a third:

- A picker or a list that stays short is loaded whole: `useAllStudents`, `useAllCourses`,
  `useAllTeachers`, `useAllStaff`, `useAllRooms`, `useAllOffices`, `useAllDiscounts`
  (`queries/loadAll.ts`, page after page, five at a time). Pass `enabled` so a window's picker
  loads only when it opens.
- What grows without end is **paged, searched and filtered by the server**: Students, Payments,
  Expenses, a group's payments, activity. `usePages` + `useWithin` + `Pagination`, a debounced
  term, `restart()` on every change of search or filter. Sums come from the server too
  (`/payments/summary`, `/expenses/summary`), never from the rows on screen.

A search or filter that finds nothing says `t.common.nothingFoundTitle`, never "add your
first". On the server a list's order always ends with the id (`CrudService.thenBy`), or equal
rows could come twice on one page and never on another; and `?search=` goes through
`common/services/list-search.ts`, because the databases have the C locale, where `ILIKE` does
not ignore case in Cyrillic.

**Nothing on screen may need a manual reload.** Every write goes through
`useRefresh(KEYS)` with a module-level key list — `FINANCE_KEYS` for anything that
moves money or the roster — never a hand-rolled one-key `invalidateQueries`, because
a payment also changes debtors and the dashboard. Detail panels are one query keyed
`qk.students.detail(id)` / `qk.courses.detail(id)`, deliberately *inside* their
resource family, so the list page's invalidation refreshes the open panel too; a
panel holding its rows in `useState` cannot see an edit made in the list modal
behind it.

**The socket lives at `/api/socket.io`, and must stay under `/api`.** It is
authenticated by the same httpOnly access cookie as the HTTP API, and that
cookie is set with `path=/api`. A socket served from `/socket.io` is therefore
a socket the browser sends no cookie to: the handshake arrives anonymous, the
gateway closes it, and every realtime feature dies silently while HTTP carries
on working — which is exactly how it shipped, unnoticed, until live chat was
reported broken. Widening the cookie to `/` would fix it too, at the cost of
sending the access token with every static asset. The Caddy matcher needs no
change, because `/api/*` already covers it, and the Vite dev proxy needs
`ws: true` on `/api`.

**A server-side `disconnect()` is final.** socket.io-client does not reconnect
after one (`reason === 'io server disconnect'`), so a handshake rejected for an
ordinary, temporary reason — a cold load where the access cookie is still the
expired one and the refresh lands a moment later — would kill realtime until
the page was reloaded. `SocketProvider` retries a few times with a backoff and
then stops.

**The chat widget restores its thread from the server**, not only from
`localStorage` (`GET /chat/threads/mine`, which never creates one). The stored
id is still tried first because it needs no request; the server is what makes
a conversation follow the person rather than the browser.

**Only a reply reaches a school.** A visitor's message is forwarded to the
Telegram group; staff answer by *replying* to it (or `/reply <threadId> …`),
matched by Telegram message id. A loose message in the group is ignored — the
original fell back to "the most recently active conversation", which sent
ordinary group chatter to whichever school wrote last. The widget draws a sent
message at once and `settle()` swaps it for the real one when it arrives over
the socket; without that match every message showed twice.
**An edited reply corrects the message already saved** (2026-12-12, work item #17): the
same row and time, pushed under the same id so the open chat changes its text, with no
new bell or unread count; a repeated delivery changes nothing, and an edit that now
points at another conversation is ignored, so one school never reads another's words.
**Answers come only from the support group** (2026-12-12, work item #18): the chat live
chat posts to (`telegram_settings.group_chat_id`, else `TELEGRAM_GROUP_CHAT_ID`), checked
in `TelegramController.receive` after the centres' and Mini App handlers. A school reads an
answer as EduWay's own words, and anybody can write to the bot or add it to a group, where
`/reply` used to work. No group set means nobody can answer. What looks like an answer from
elsewhere is logged with the two chat ids, never its text. `/reply` keeps its text as typed,
line breaks included.
**A support group that becomes a supergroup gets a new id, and live chat follows it**
(`TelegramService.followGroup`), told by Telegram's service message (`migrate_to_chat_id`)
or by its refusal of a visitor's message, which is then sent once more; a site that shares
its bot may only ever get the second. The call that changed the id posts one note there in
the three languages, because a message from before can no longer be answered by replying to
it. Every other post to a group follows it too: see **Telegram bots**.

**A conversation is private to the person who opened it — the platform owner
included.** `ChatService.assertAccess` and the socket's `subscribe:thread`
admit only the thread's own actor (or the anonymous visitor id it was opened
under). The owner used to be let through to every thread, and since the
widget remembered one thread id per *browser*, signing in as the owner where
somebody else had chatted showed their conversation and posted the owner's
words into it. Support answers from Telegram, so nobody needs that access. The
widget's storage keys are per account (`support_thread_id:<actorType>:<id>`).

The Telegram message is built on the server from the sender's **account**, read
fresh on each message — organization, its type, name, role (and position), phone
— never from what the browser claims. It is sent as HTML with the text escaped:
Markdown made Telegram reject any message containing an unmatched `_` or `*`.

**No browser `alert`, `confirm` or `prompt` anywhere** (the owner's decision). `lib/feedback`
is a tiny store drawn by `FeedbackHost` at the root: `ask({ message, action })` is the
confirmation card (red button for `delete`/`remove`/`disable`, focus on Cancel),
`notify.error(text)` a red popup, and successes are popups top right. Those come from
the API clients, not the screens: each save, add and delete is wrapped in
`announce('saved' | 'added' | 'deleted' | …)` in `api/*.ts`, so a new endpoint gets its
popup by being wrapped there, and previews, checks and sign-in stay silent by not
being. A success arriving within a moment of another replaces it, so a step that makes
three calls shows one popup. Errors in a form being filled in stay in the form; a
server refusal nothing caught shows as a red popup (`unhandledrejection`).

`signOut` writes `null` into the session query before dropping the rest of the cache.
`queryClient.clear()` alone does not notify components already observing a query, so
the route guard kept seeing a signed-in user and stayed on the page.

**A session that ends under the person takes them to sign-in** (the owner's decision of
2026-12-09). When a request is refused and the shared refresh is refused too (401/403,
not a dropped connection), `http.ts` tells `onSessionEnded` listeners once per refresh;
`AuthProvider` ends the session on screen as `signOut` does, the guard sends them to
`/login` with the page they were on (`state.from`, which `Login` returns them to), and the
sign-in page says the session ended (`sessionEndedNote`, read once). It acts only when
this tab had a session, so a signed-out visitor's refused renewal on a public page or the
sign-in page changes nothing. Before, the page stayed up from the cache and the next save
failed with a bare 401. A 401 from `/auth/me` is renewed like any other request (the other
`/auth/*` endpoints answer for the session and are not): it used to send everyone whose
15-minute access cookie had expired to sign in on their next reload.

`/` is the public marketing page (`pages/Landing.tsx`; `pages/PrivateSchools.tsx`
beside it), deliberately outside every route guard so a signed-in customer can
still reach it — the header swaps the sign-in pair for one link into the app. Its
marketing copy lives apart from the app dictionaries in `pages/Landing.copy.ts` and
`pages/PrivateSchools.copy.ts`; the header, footer and contact block are shared
(`components/marketing/`). The support-bot link and support mailbox are two
constants in `components/marketing/links.ts` and have nothing to do with the
per-organization Telegram integration.

**The public pages are search-engine pages, and only production is indexed.**
They are `MARKETING_ROUTES` in `src/seo/site.ts` — the front page and the
private-schools page, each with one address per language: Uzbek unprefixed (`/`,
`/xususiy-maktablar`), Russian and English under `/ru` and `/en`. **The address
decides the language, never the browser** — `/ru` is always Russian — so what a
search engine indexed is what a visitor sees; `useMarketingPage` moves a visitor
arriving on an unprefixed address to a language they chose before (on arrival only,
so Back works), lets a signed-out visitor adopt the page's language, and never
rewrites a signed-in account's. `pnpm --filter @edu/web build` is three steps:
`vite build`, an SSR build of `src/prerender.tsx`, and `scripts/prerender.mjs`, which
writes each public page as finished HTML — its text plus the `<head>` from
`src/seo/head.ts` (title, description, canonical, hreflang, link preview,
Schema.org) — into `dist/<path>/index.html`, and `dist/sitemap.xml`. Yandex's
crawler and the ones behind ChatGPT, Claude and Perplexity run no JavaScript; an
empty `<div id="root">` was all they ever saw. Two rules follow: **anything the
public pages import must not touch `window`, `document` or `localStorage` at module
load or while rendering** (`lib/theme.ts` and `i18n/language.ts` are guarded;
browser work goes in effects), and `index.html` keeps the markers the prerender
replaces (`<html lang="uz">`, `<title>EduWay</title>`, `<!--seo-->`, `<!--app-->`).
Every other address gets `dist/app.html`, the empty shell with `noindex` —
**not** `index.html`, which is now the Uzbek front page. nginx (`apps/web/nginx.conf`)
offers search engines only the `eduway.uz` host, judged by the Host header the
central Caddy passes through: every other host (test.eduway.uz included) answers
`X-Robots-Tag: noindex`, a robots.txt that disallows everything
(`public/robots-disallow.txt`), and no sitemap or `llms.txt`. `public/llms.txt` is
the plain summary AI assistants read; the hex-named `.txt` beside it is the
IndexNow key for pinging Bing and Yandex. A new public page is an entry in `PATHS`,
a copy file, a component, a case in `MarketingPage`, and its title in `seo/head.ts`;
the router, prerender and sitemap follow. Every claim on these pages is something
the product does (education centres have no attendance, for instance), and
competitors are not named — the owner's decision.

**EduWay calls itself an ERP, never a CRM, wherever organizations look** (the owner's
decision of 2026-12-02): the panel's tagline and every sentence on the public pages say
ERP. "CRM" survives only as a search alias — the second of `ALTERNATE_NAMES` in
`seo/head.ts` and the "also searched for as" phrases in `public/llms.txt` — because people
still search for one. The platform's own sales CRM (the admin dashboard's CRM and Team
tabs, `crm.*` permissions) really is a CRM and keeps the name.

**The Google Ads tag loads on production's public pages only** (`lib/googleAds.ts`,
started from `main.tsx`): the host must be `eduway.uz` and the visit must start on a
public page — the `MARKETING_ROUTES`, `/login`, `/register`, `/apply`. Never on test,
never inside the app, so Google does not see customers using their own data (the
owner's decision). It is loaded from code, not pasted into `index.html`, so the page
list cannot drift from `MARKETING_ROUTES`.

**The website runs as a Telegram Mini App** (the owner's decisions of 2026-12-10; the
bot is under **Telegram bots**). `lib/telegram.ts` decides once, before the first render
(`startTelegram` in `main.tsx`): a visit is Telegram's only when the address it opened
carries Telegram's launch parameters (`#tgWebAppVersion=…`), remembered for the tab in
sessionStorage because the first navigation drops the `#…`. Only then is
`telegram.org/js/telegram-web-app.js` fetched — an ordinary visitor pays nothing — and
the first render waits for it at most four seconds. Inside Telegram the app calls
`ready()` and `expand()`, turns off vertical swipes (a list scrolled to its top must not
pull the app shut), paints Telegram's bar and background in the app's own light or dark
colours (`CHROME`; Telegram's own theme is not followed), opens links to other sites with
`openLink` and t.me links with `openTelegramLink`, and puts `tg` on `<html>`, where
`--safe-top`/`--safe-bottom` become the `--tg-*` safe areas Telegram's script writes
(0 everywhere else, so the layout always adds them). **Telegram's Back button**
(`TelegramBridge`, at the router's root) shows while "back" has somewhere to go: an open
dialog, the phone menu or a confirmation card first (`useCloseOnBack` in
`lib/backStack.ts`, newest first), then the visit's earlier pages (`history.state.idx`).
**Telegram Web (web.telegram.org) is not supported** (Boss's assumption): it frames the
app on its own site, where our `SameSite=Lax` cookies are not sent, so in a frame the app
does not start and `TelegramWebNote` offers "Open in browser". nginx lets only our own
pages and `https://web.telegram.org` frame the site (`frame-ancestors`, which also ends
framing by anyone else); the Telegram apps open it unframed. The Google Ads tag never
loads in the Mini App.

**Files save through `downloadFile` (`lib/download.ts`), never `saveFile` directly.** A
webview has no save dialog, so in the Mini App the page asks `POST /download-links` for
a link to that one file and hands it to Telegram's `downloadFile` (8.0+) or the phone's
browser (`openLink`); in a browser it fetches the file as before. See **Identity** for
what the link is. A new file route gets `@DownloadLink()`.

**Printing goes through `usePrint()` (`lib/print.ts`), never `window.print()`.** Telegram's
webview cannot print and `window.print()` there does nothing, so in the Mini App the page
opens in the phone's browser (`openLink`) with a note that it may ask the person to sign
in first. In a browser it prints as before.

**A phone gets the same app, laid out for a phone** (the owner's "Yes, fix them" of
2026-12-10, #13; 360–430 px, in Telegram and in a phone's browser). Desktop is unchanged.
- **A list table is cards below 640 px.** Put `phone-cards` on the `<table>` and
  `style={phoneCardLabels([...])}` (`lib/phoneCards.ts`) with the header's own texts, one
  per column. Each row becomes a card and each cell a line, with its column's name on the
  left. On a cell, `data-phone` is `title` (the row's name, first), `actions` (the buttons,
  last), `wide` (label above a long value) or `hide`. A totals row names its cells with
  `data-label`, because a cell spanning columns throws the count off. The CSS is in
  `index.css`, and from 640 px up none of it applies. A new list table gets the class.
  Grids whose columns are the point stay tables that scroll sideways: the timetable, a
  week, the register, the journal, the monitoring matrices, a period's marks, the Tabel.
- **The support chat has no corner button below `lg` in the panel**, because it sat on
  top of buttons ("Manage schedules", a row's delete). It is *Support chat* in the phone
  menu, with the unread count, and the menu button shows a red dot when support has
  answered. `ChatWidget`'s `buttonOnPhones={false}` turns the corner button off; the
  screen then opens the chat itself. On the admin dashboard the owner's button is
  desktop-only, since support is answered from Telegram. Telegram's Back closes the chat.
- **The phone top bar** shows the organization's name on two lines. Below 640 px the
  language and theme move to the foot of the phone menu, and the language list there
  opens upwards (`placement="above"`).

**Groups is one table, at centres and schools alike** (Boss's decisions of 2026-12-18, #24;
`pages/Courses.tsx`): no cards and no switch, `phone-cards` below 640 px. It loads **every**
group (`useAllCourses`, page after page in the API's name order) because its search and
branch filter run in the browser. A
group's student count is `CourseDto.enrolledCount`, its active enrolments counted on the
server (`CoursesService.enrolledCounts`, one query per page), as its own page counts them;
never count in the browser from a page of enrolments, which at a bigger centre missed the
older ones. A school shows the lesson-times column only while one of its groups still has
something for it (an old `schedule` note), since its lessons are the timetable's.

**Groups shows a page at a time** (#25: the owner asked for "per page and pagination";
the rest is Boss's). 10, 25, 50 or 100 a page, 25 at first, cut in the browser **after**
search and the branch filter, so both still look through every group and the count is
what they found. Changing the search, the branch or the size goes back to page 1;
opening a group or editing one keeps the page; when the last page goes (its groups
deleted), the last one left is shown. The foot of the list is
`components/Pagination.tsx`, shared with Students, Payments, Expenses, a group's payments and
the activity logs: the screen keeps `page` and `perPage` (`lib/usePages.ts`), and gives it the
search row as `top` (with a scroll margin for the sticky top bar), which it brings back into
view at every turn. Previous and Next appear only with
more than one page; on the first and the last one the button in use is switched off, so
the page number between them takes the keyboard's focus. From `lg` up a screen with it
leaves room at its end (`lg:pb-20`), or the support chat button covers the last row's
buttons and the controls.

**App screens load on first use** (`router/lazyPage.ts`), so the public pages do not
download the whole app. A tab left open across a deploy asks for chunk files the new
image lacks; that failure reloads the page once (guarded by a sessionStorage stamp)
and lets a second failure through rather than loop.

**Every screen is Uzbek, Russian and English.** Strings live in
`src/i18n/{en,uz,ru}.ts`; `en` defines the `Dictionary` type and the other two are
checked against it, so a missing or stale key fails the build. Components read
`const { t } = useI18n()`. Built-in codes (statuses, genders, the default payment
methods) go through `labelOf(t.status, code)`; an organization's own values —
subjects, levels, group names, custom payment types — are data and show as typed.
The language comes from the account (`users.language` / `admins.language`, `null`
= never chosen), else the browser's stored choice, else the browser's language;
switching while signed in PATCHes `/auth/me`. `http.ts` sends the on-screen
language as `Accept-Language`.

**Dark mode is a palette swap, not `dark:` classes.** `tailwind.config.js` makes
`slate-*`, `bg-white` and the *tints* of each accent (`bg-*-50/100/200`,
`text-*-600…900`, `border-*-100/200/300`) CSS variables, and `<html class="dark">`
swaps their values — slate turns over, `bg-white` becomes a dark surface, tints go
deep with light text. So write screens in ordinary light colours and they follow;
`text-white` on a coloured button stays white, and the strong accent shades are
untouched. Something that must stay dark in *both* themes (the camera picture, a
modal's backdrop) uses `black` or `neutral`, which are not swapped; a new accent
family must be added to `ACCENTS` in the config. Print always uses the light
values. The theme is light until chosen, kept in `lib/theme.ts` (a tiny store,
applied before the first render), remembered in `localStorage` for signed-out
pages and on the account (`users.theme` / `admins.theme`) like the language — the
account's choice wins when a session resolves.

**Logos.** EduWay's mark is `public/logo.png` (transparent, with the favicons
and the touch icon beside it), drawn by `BrandLogo` wherever the brand appears and
left as it is in both themes. An organization's own logo is set **only by the
platform**, on the admin dashboard's organization cards (`organizations.update`):
`organizations.logo` is `bytea`, `select: false`, and an upload is PNG, JPEG or
WEBP judged by its first bytes — SVG is refused, since it can carry script and
would be served from our own origin. Its people read it from
`GET /api/organization/logo`; `logo_updated_at` is both "has one" and the cache
version (`?v=`, served immutable). `OrgLogo` shows it in the panel's sidebar and
top bar, and EduWay's while there is none or it fails to load.

All display formatting goes through `lib/format.ts`. Uzbek month names and digit
grouping are written out by hand: Chrome ships ICU without Uzbek data, and `Intl`
silently renders "2026 M09" and "2,110,000". (Node has full ICU, so the API can
use `Intl` for Uzbek.)

The wire format is camelCase, and relations are flattened (`studentName`, `courseName`)
rather than nested. Build an edit form **field by field** from the row, never
`setForm({ ...row })`: TypeScript's excess-property check skips spreads, so the row's
`id`, `createdAt` and flattened names ride along and the API's whitelist rejects the
save with a 400. That shipped once, on the student and group editors.

## Private schools

Organizations are `course_center` or `private_school`. A school keeps every course-centre
screen and gains the academic ones: **Curriculum, Classes, Schedule, Grades**, school tabs
on the student profile, and the **Tabel**. `@SchoolOnly()` in
`common/guards/access.guard.ts` refuses a course centre; who may open each school screen is
a role permission like everything else (see **Roles and permissions**). `users.role ===
'teacher'` still matters inside the school services: it is what limits a teacher to their
own class × subject pairs (`SchoolAccessService`), whatever menus their role opens.

The spine is `academic_years` → `grading_periods` (four quarters or two semesters, chosen
per year and generated from its dates) → `classes` (year + grade + section, displayed
`7-A`) → `student_class_history`. **Membership is never edited in place**: a transfer ends
one row and opens another, and a partial unique index allows one open row per student per
year. Leaving the school ends every open row, sets the student `transferred` and writes a
`student_exits` row — and every school table references `students` with ON DELETE RESTRICT,
so a student with any academic record cannot be hard-deleted at all.

`curriculum` (year + grade + subject + weekly hours) is the source of truth;
`class_subject_assignments` says which class studies it and who teaches it. The timetable
may only place an assigned subject, and its two conflicts — one lesson per class per slot,
one per teacher per slot — are unique indexes, not just service checks. Weekly hours are
*reported* against the curriculum, never enforced: a school may deliberately run more or
fewer lessons.

Marks are given only in a subject assigned to the class, and two academic years can't
share a day (the owner's decisions of 2026-11-26).

Marks are 1–5 (`grades`), and period and year grades (`final_grades`, `grading_period_id`
null = the year) are only ever **suggested** — `suggest()` rounds the average, a person
confirms it. A locked period or a closed year is read-only for everyone, teachers and
administrators alike. Deleting a mark voids it (`voided_at`); nothing is removed.

**A timetable entry is a plan; a `lesson_sessions` row is what happened.** The weekly
timetable says which dates a lesson falls on, so the journal computes those dates and
shows a row for each with `id: null`; the database row is written the first time somebody
opens it. Generating a term in advance would only produce empty rows for the next
timetable change to orphan, and it would make "a row exists" mean nothing. Class, subject,
teacher and slot are copied onto the session rather than read through `lesson_id` (which
is ON DELETE SET NULL), so moving Tuesday's physics to Wednesday cannot rewrite March.

**Attendance and grades belong to the same session and finish separately.**
`attendance_completed_at` and `grades_completed_at` are independent stamps: the register
is taken during the lesson, the marks may follow days later, and neither waits for the
other. Completing is a statement, not a lock — a teacher corrects their own lesson until
the grading period is locked. Every save returns the `changes` it made
(`present → absent`), and that is what the activity log records; the response carries them
because the audit row has to be written from the same transaction as the change.

**Lesson types are data, not an enum.** `lesson_types` is per school: six are created with
it and carry a `code` the interface translates, and a school's own additions have `code`
null and show as typed. The type is chosen on the **curriculum** and inherited by the
timetable, the session and every mark given in it, so reports can group by it. A built-in
can be renamed or hidden but never deleted — marks already given still name it. A course
centre's types are another table with other rules: see **The type of a lesson**.

Rooms stay free text and a double booking is **reported, not refused**
(`GET /school/lessons/room-conflicts`, asked while typing): schools share and split rooms,
unlike a class or a teacher, whose clashes are unique indexes.

`GET /school/monitoring`, `/school/reports/attendance` and `/school/reports/grades` are
derived on every request and store nothing, so a correction made this afternoon shows up
at once. The attendance denominator is each student's own register lines, never the number
of lessons — a student who joined in March is not marked down for February.

A Tabel stores a `snapshot` of exactly what it printed plus `TR-<year>-<6 digits>`, unique
per school, so the document can be shown again even after grades move. It prints from the
browser (`/school/tabel/:id`, `data-print-hide` on the chrome); there is no server-side PDF.

**A school's group has no week, switch or end date of its own** (the owner's decisions).
Group schedules and the attendance calendar are a course centre's (see **Group schedules and
attendance**), and a school's group has no `course_sessions` at all: its lessons are the
timetable's, through its classes (below). Its end date is the last day of the latest school
year among its connected classes, written by `SchoolGroupDatesService` whenever a class is
connected or deleted or a year's end moves; it is stored, not derived on read, because
billing reads `courses.end_date` everywhere. A group with no class keeps the end date it
has, since clearing it would bill a finished group's students for every month since.
`CourseDto.phase` (not started, active, ended) is worked out from its dates and the
organization's today on every read, at a school and a centre alike (a centre's end is its
last schedule's — see **Group schedules and attendance**): the dashboard counts by dates,
and Payments offers any group that has not ended, so a group can be paid for before it
starts. The API drops `endDate` and `isActive` from every group form; `is_active` is no
longer read anywhere and is kept true. A school's group shows a badge on Groups only when
it is not running; a centre's always does, *Faol* included (the owner's decision).

**A week of lessons on a group's page and a student's** (`SchoolWeekService`). A group is
what parents pay through and a timetable belongs to a class, so `classes.course_id` says
which group a class is in; it is chosen in the timetable screen, and one group can hold
several classes (7-A and 7-B). The week comes from the journal's own `lessonsBetween`, so
it cannot disagree with the journal, and it stores nothing. On a group's page a lesson opens
its journal page where `canOpen` says so, which is the server asking the same rules the
lesson page will. On a student's it carries their marks, and each spell in a class counts
only for its own dates. A mark added from the Grades screen names no lesson, so it sits on
that subject's lesson that day, or under the table if there is none: it is never dropped.
On a group's page the table starts collapsed (the browser remembers it open) and shows each
class's lesson now and the next one, from `GET /school/groups/:id/now`: the organization's
clock, about today whatever week the table shows, and asked again every minute.

Teacher sign-ins are `users` rows with role `teacher`, linked from `teachers.user_id` and
created from the Teachers page, in both kinds of organization. They never appear on Staff. `overallResult()` is the Uzbek
convention: all 5 excellent, all 4–5 good, any 3 satisfactory, any 2 unsatisfactory, and
`incomplete` while a subject has no final.

## Rooms and cameras

A `rooms` row is a place with a camera on it. Rooms exist because a camera has
to hang on something stable: the school timetable's `schedule_lessons.room` is
still free text, and matching a camera to a typed string is a typo away from
nothing. Names are unique per organization, case-insensitively.

**Office → room → camera, and nothing skips a step.** `rooms.office_id` is NOT
NULL: "which 101-xona?" is unanswerable the moment a second branch exists, and
a camera on a room nobody can place is worse than no camera. Its foreign key is
RESTRICT — `SET NULL` cannot survive a NOT NULL column, and CASCADE would let
deleting a branch quietly take its rooms, their cameras and every lesson's
location. **A group's sessions may only use rooms in the group's own branch**;
the editor offers no others, moving a group to another branch clears the rooms
on schedules still in use, and `SchedulesService.assertRooms` refuses the rest,
because the filtered list is a convenience and not the rule. Rooms are created and deleted in
Settings → Rooms, where their branch is edited; the Cameras screen only
attaches, changes and removes a camera on a room that already exists.

**`course_sessions` replaced the free-text `courses.schedule`.** "Is a lesson
happening in this room right now" cannot be answered by the string
`Du, Chor, Juma 15:00`, so a group's week is rows of day + start + end + room.
The migration converted every schedule it could read with confidence — a day
*and* both ends of a time range — and left the rest in `schedule`, which the
group form now shows as a note to be cleared. **The room is on the session, not
the course**, because a group genuinely moves between rooms during the week and
the camera has to follow the lesson. Sessions are saved as one whole list with
their schedule (see **Group schedules and attendance**). Overlapping sessions on
one day are refused — both would be "live now", and the camera button would have
to guess.

**The camera URL never leaves the server.** `rooms.camera_url` carries the
camera's own credentials, so it is AES-256-GCM encrypted (the same
`EncryptedTransformer` as the Telegram token) and `select: false`.
`camera_configured` is a Postgres *generated* column over it, so the room list
can say which rooms have a camera without loading the secret, and the flag
cannot drift from the thing it describes. No DTO carries the URL, and an empty
box on the edit form means "keep the camera you have".

**go2rtc translates RTSP; the API is the only thing that talks to it.** The
`camera` container is on the `internal` network with no alias on `caddy_net`
and no published port, so nothing outside can reach it. The browser asks
`GET /api/cameras/:roomId/stream`, which checks the cookie and the tenant, then
pipes fragmented MP4 back from the gateway. MP4 over HTTP rather than WebRTC:
WebRTC wants UDP ports on a host that deliberately publishes none, and this
arrives through the same reverse proxy, already authenticated, for the price of
a second of latency. Every gateway call passes `src` (the URL) **and** `name`
(an opaque id from the room). go2rtc resolves that pair itself — reusing the
stream under that name, re-pointing it when the URL changed — so there is no
registration step to go stale, nothing to clean up on an edit, and a gateway
restart heals on the next request. The name still matters: without it every
viewer would dial the camera separately instead of sharing one connection.

`CAMERA_GATEWAY_URL` lives in compose, not `.env` — it is an internal address,
not a secret. Absent, the API reports `gatewayConfigured: false` and the screen
says video is not set up rather than failing.

`GET /cameras/live` derives everything on each request from today's real lessons
(`LessonCalendarService`, so a moved lesson shows at its new time and room) and the
organization's own clock (`currentTime`/`currentWeekday` in `@edu/core`, from
`APP_TIMEZONE`). The browser never decides what "now" is: a laptop with the wrong time would put
the camera button on the wrong room. The group detail page finds its own live
room in that same response, so no second endpoint exists to disagree with it.

Watching is `cameras.view`; attaching a camera is `cameras.manage`.

## Group schedules and attendance

**Course centres only.** `@CentreOnly()` refuses a private school on every route here, and
the interface shows it none of this; see **Private schools** for what its groups keep.
`CENTRE_ONLY_PERMISSIONS` are left out of a school's role editor and default roles.

A group's teaching is one or more `course_schedules` (teacher, dates, colour), each
with weekly `course_sessions`. Several can run at once: Mon/Wed/Fri with one teacher
and Saturday with another. `courses.teacher_id` stays as the group's own teacher and
the default for a new schedule.

**Upcoming, running and ended are derived, never stored**, so a schedule starts on its
own date with nothing having to happen (`scheduleStatus` in `lesson-dates.ts`). A
schedule starts no earlier than its group (`effectiveRange`) and may end whenever it
likes.

**A centre group has no switch or typed end date; it ends with its last schedule** (the
owner's decisions of 2026-11-24). Its start date is required on the form and decides
*Boshlanmagan*; a group made before that keeps none until someone types it, and counts as
running. `CentreGroupDatesService` writes `courses.end_date` after every schedule add,
edit, change and delete: the latest end among the group's schedules, and null while any
runs on with no end or there is none. It is stored because billing reads it — once the
group ends its students stop being billed — and in a group billed by lessons a moved end
works the recorded months out again from this month on. The migration dropped every typed
end date, including those of groups with no schedule (the owner's choice, knowing their
remaining students are billed for the months since).

**Lessons are worked out, not stored.** `LessonCalendarService.between` is the one place
that answers "what lessons are there", for the calendar, the clash check, the cameras
and a teacher's day, so they cannot disagree. A `course_lessons` row is written only
once attendance is saved or the lesson is moved. A lesson's identity is
`(session_id, original_date)`, which exists before any row does and survives a move, so
routes address `/courses/:id/lessons/:sessionId/:originalDate`. Date, time, room and
teacher are copied onto the row, so changing a schedule later cannot rewrite the past.

**Three ways to change a schedule, by its state.** Upcoming: edit or delete freely,
because nothing depends on it. Running: `change` ends the row the day before the chosen
date and starts a new one with the same colour, so history keeps pointing at what was
true then; lessons moved one by one stay where they were put, and the date must be after
the last attendance. Same teacher and same slots means only the end date moved, which
updates in place with no new version. Ended: a record. A running schedule with no
`course_lessons` rows can still be deleted, so one started by mistake is not stuck.

**One clash check for every path** (`ScheduleClashService`): add, edit, move and change.
A teacher or room is never in two groups at once, and a group never has two lessons at once.
These are refused, not warned about. It runs under one advisory lock per organization, because the
clash is about overlapping times on computed dates, which no unique index can express;
attendance takes the same lock so a change that reads it cannot race a register. Clashes
already in the data at upgrade were left alone. A finished group holds nobody, because no
lesson is worked out past its schedules' ends. The forms ask
`preview` while typing and show the clash in the reader's language from a code; the
refusal on save is a keyed message, for whoever loses a race.

**Attendance belongs to one lesson, and touches money only in a group billed by lessons**
(the centre on Kunlik, the group with lesson days). There a
missed lesson is *to'lanadi* or *to'lanmaydi* (`course_attendance.charged`): Kelmadi
defaults to the first, Sababli to the second, and only staff with `groups.attendance`
may switch it — a teacher account marks the lesson and the default stands (the owner's
decision). It is switched in the register, on its summary (`PUT …/charge`), or on the
student's own page, in the day's window (`GET /students/:id/lessons`). The marks are the school
journal's (came, absent, late, excused). The register is who was in the group that day:
`enrollment_date` and `enrollments.ended_on`, which is set when someone leaves, plus
anyone already marked. The month's percentage is came (late included) over everyone
marked. Attendance is refused on a future lesson (and, for a teacher account, once it has
closed — see **Attendance discipline**), and a lesson with attendance cannot be
moved, since it happened on that date. A lesson dated before its schedule existed is
`unrecorded` rather than `notTaken`: nobody could have marked it, and otherwise every
group would have opened on a month of red squares on the day this shipped.

**A centre student's page opens in two halves** (the owner's design of 2026-12-19, #28,
`board/designs/student-page-halves.html`; he asked first for a calendar, #14, and then for a
smaller one): the details on the left and the attendance calendar on the right, above the tabs
and as tall as each other from 1280 px up, one under the other below that. There is no
Attendance tab and no list of lessons any more. `StudentLessonsCard` loads
`GET /students/:id/lessons` (`students.view`, as the page itself), `StudentLessonCalendar` draws
it. A school's page keeps its own card and never asks for it.

- **Every day is one line** (his "if I can see the number and letter, that's enough"): the number
  and the mark as a letter, 34 px high, 32 px on a phone. A dash is not marked, an upcoming lesson
  is only a bordered box with a bold number, a moved one is drawn as on the group's calendar
  (crossed out where it was, an arrow and the day). Only a day with several lessons grows. The
  words are in the counts, the hover text and the day's window.
- **A group's dot shows only when the month has two or more groups**, on the corner of the mark,
  where it takes no width; an upcoming lesson has the dot alone. The colour is the student's own
  (`groupColours` in `lib/schedule.ts`, the groups in name order), not its schedule's: a
  schedule's colour is chosen within its group, so two groups nearly always shared the first one.
- **Sizes follow the card's width, not the screen's**: `box-mid:` (from 400 px) and `box-wide:`
  (from 704 px, where the counts stand beside the days) in `tailwind.config.js` are container
  queries for a box with `[container-type:inline-size]`. Keep a `Modal` or anything else `fixed`
  outside such a box: some browsers place it inside the box instead of over the screen.
- **The page under it does not jump**: an empty month keeps its faded days, six weeks always have
  room beside the details, and the month before stays, dimmed, until the next one has loaded.
- **The day's window is the only place** on this page with a lesson's time, its reason and the
  charge switch, so nothing about a lesson may be left out of it. It is a `Modal`, so Telegram's
  Back closes it.

**Teacher accounts reach this through `myLessons.*`, not `groups.view`.** `groups.view`
also opens the student and teacher lists, because pickers read them, and a teacher has no
business there. `myLessons.view` opens `/my-lessons` and the calendar routes;
`myLessons.attendance` marks. Whatever menus a role opens, `GroupAccessService` limits a
centre's `users.role === 'teacher'` account to
groups that name them, on the group, a schedule or a single lesson, and anything else
answers *not found*. Staff use `groups.schedules` and `groups.attendance`.

Weekly times are no longer on the group form. A schedule is entered as weekdays, one time
and one room (`WeeklyPlanInput`): an exception is one lesson moved afterwards, and a
different pattern is another schedule. One that already differs from day to day, as a group
converted from the old list can, keeps the row editor. Everything here sits in the `courses`
query family and refreshes through `SCHEDULE_KEYS`, which adds cameras and rooms.

## Teacher salaries

**Course centres only, web only** (the owner's scope of 2026-12-08). `@CentreOnly()` on
every salary route, so a school gets 403 `school.onlyCentres`, and a school sees no menu,
no Settings tab and nothing in its role editor: `CENTRE_MENUS = ['salaries']` in
`@edu/contracts` is applied like `SCHOOL_MENUS` (`default-roles.ts`, `RolesService.knownHere`,
`Permissions.tsx`, via `isCentreOnlyPermission`), and the web's menu, route and
`firstAllowedPath` check the organization's kind as well, because a school's director has
`grants.all`. Permissions: `salaries.view` (the Salaries page, the tariff list, a teacher's
salary tabs), `salaries.pay` (record and cancel payouts, KPI and penalties),
`salaries.tariffs` (tariffs and a teacher's tariff). "Full access" holds all three and "Staff member" none. Mobile and the
teacher's own pay come later; nothing is in `board/contracts/mobile-api.md`.

**Three types, chosen by the tariff** (the owner's decisions): `per_lesson` (each lesson
the teacher taught with attendance saved), `per_student` (each student marked came or late
in such a lesson) and `monthly` (the month's amount × days worked ÷ the month's days). A
lesson counts for the teacher **on its `course_lessons` row** (a substitute is paid for the
lesson they took), and only once its register is saved; the page says how many lessons
still have none. A centre names its own tariffs in Settings → Salary tariffs; a teacher
holds one, and its type is theirs. `TeacherDto` carries no salary fields, because
`GET /teachers` is open to `groups.view`.

**Everything is dated by month and nothing is reworked backwards.** A tariff's amount
(`salary_tariff_rates`) and a teacher's tariff (`teacher_salary_terms`) each apply from the
month they are set in; setting either twice in one month overwrites that month's row, and
setting it back to last month's deletes it. **A tariff applies from the month it is set,
with no reaching back** (the owner's decision Q1, 2026-12-08), so earlier months keep what
they were worked out with. A tariff's type never changes. Deleting a tariff a teacher is on
this month is refused (`salaryTariff.inUse`); one only past months name is archived, not
deleted, so those months still show its name.

**A month's pay is never stored.** `salaryForMonth` in `@edu/finance` works it out on every
read from the lessons and register, the terms and the work periods, so a corrected register
moves the month at once. **A running month shows the whole month and can be paid up to it**
(Q2, 2026-12-08): lesson pay is marked *so far*, and a monthly salary counts an open work
period to the month's end, marked *for the whole month*. **Pay below what was paid shows "Overpaid"**, settled by hand (Q3, 2026-12-08): the status
(`salaryStatus`, never sent) is `noTariff`, `none`, `unpaid`, `partial`, `paid` or `overpaid`.
A teacher with a work period, a counted lesson, a payout, a KPI or a penalty in a month is
listed for it.

**Payouts are their own ledger, apart from Expenses** (the owner's decision): no Expenses
row and no change to the dashboard's profit. `POST /salaries/:teacherId/payouts` locks the
teacher row (`SELECT … FOR UPDATE`) before working the month out, exactly as recording a
payment does, because two clerks paying the same month at once would otherwise both pass
the "not more than owed" check. It refuses a future month, a payout of 0, a date in the
future, a payment method not in Settings, a month with no tariff, nothing owed and more than
owed. A payout is never edited or deleted: `POST /salaries/payouts/:id/cancel` takes a reason
and keeps the row struck through. Because money depends on them, a teacher with a payout
(`teacher.hasPayouts`) and a group with a lesson in a paid month (`group.hasPaidLessons`)
cannot be deleted.

**Work periods** (`teacher_work_periods`) are when a teacher worked here, for the monthly
type's days: adding a teacher opens one (the start date, today unless typed), setting them
inactive ends it (the leaving date), and setting them active again opens a new one after the
last. One open period per teacher is a partial unique index. The same code runs at a school,
which never sees the dates.

**A teacher account reads at most its own row and changes nothing** (`SalaryAccessService`),
whatever menus its role opens; no default role gives it salaries.

**KPI and penalties** (the owner's decisions of 2026-12-12, work item #19,
`board/designs/teacher-kpi-penalties.md`). Both are given by hand for a teacher's month: whole
so'm above 0 and a reason, nothing automatic. **The month's pay is salary + KPI − penalties,
never below 0** (`salaryTotal` in `@edu/finance`), still worked out on every read; what
penalties could not take is not carried into another month. `SalaryRowDto.total` is that pay,
and `salary`, `kpi` and `penalties` beside it are the parts, so every total on screen can be
explained. Status, owed, overpaid and "pay everything still owed" follow `total`. With no
tariff the pay is KPI − penalties, and `salary` stays null (shown as *No tariff set*, with
the link to set one); the month is `noTariff` only while it has neither. A KPI paid out and
then cancelled in a month with no tariff shows as overpaid, never as nothing.

**They are a ledger like payouts** (`salary_adjustments`): never edited or deleted, a mistake
is cancelled (`POST /salaries/adjustments/:id/cancel`) and given again, and giving or
cancelling locks the teacher's row as a payout does, since all of them change what is owed. A
month may be any from the one the teacher started in (`earliestMonth`) to the current one. A
teacher with any on record cannot be deleted (`teacher.hasAdjustments`, worded "salary
records" because whoever deletes teachers may not be allowed to see them).

**A penalty may name one skipped lesson**: the teacher's own `attendance_checks` row with
`on_time = false`, the same rows as the director's monthly report, so a substitute's skip is
theirs. It counts in the month of the lesson, and a lesson has at most one penalty that is not
cancelled (the partial unique index `ux_salary_adjustments_check`). Filling the register in
later changes neither the skip nor the penalty. The lesson's date, time and group name are
copied onto the row, because deleting a group takes its checks with it: the penalty then
keeps its money and its words, and only `check_id` becomes null.

**The teacher is told nothing** (the owner's decision): no Telegram message, no bell, and a
teacher account's own salary, where a director's role opens it, is worked out without them.
`GET /activity` names sums and is open to anyone who can see students or groups, so it leaves
out every entry about pay (payouts and tariffs too) for an account without `salaries.view`,
and always for a teacher account. A new entry about pay joins `SALARY_ENTITIES` there.

**On the web:** Finance → Salaries (`/finance/salaries`), Settings → Salary tariffs
(`/settings/salaryTariffs`), and the teacher's page (`/teachers/:id`, both kinds of
organization), which at a centre adds the Salary, KPI and penalties, and Salary months tabs.
The breakdown, the payout and cancel dialogs and the tariff picker are one set of components
(`components/salaries/SalaryParts.tsx`, with `Adjustments.tsx` for KPI and penalties) used by
both screens, refreshed through `SALARY_KEYS`. The KPI tab reads the same
`GET /salaries/:teacherId?month=` as the breakdown. A teacher's tariff is set when they are added or from their page's Salary
tab (with its history and the "applies from" note), not in the edit window.

## Tasks

Work a boss hands to a member of staff. A task may hang off a student — the
button sits with the other actions on the profile — or stand on its own, so
`student_id` is nullable and `assignee_id` is not: an unassigned task is a
note, and notes belong elsewhere.

Creating, rewriting and deleting are `tasks.create` / `tasks.update` /
`tasks.delete`; without `tasks.viewAll` a person sees only their own tasks. An
assignee may change the status of their *own* task without `tasks.update`,
which the service checks rather than the guard, because it depends on the row.
Teacher accounts cannot be chosen as an assignee.

**`overdue` is never stored.** Whether a task is late is a question about
today, and a stored answer is wrong by the next morning; it is derived on
every read from `due_date` and `ClockService.today()`. The browser is not
asked either — `TaskDto.overdue` comes from the server, so a laptop left open
overnight cannot colour the wrong rows red. `overdue_notified_at` is the
opposite kind of fact — "have we already told them" — so that one *is* stored,
and it is what stops the sweep sending the same notification every hour. It
clears when a task is reopened or given a new deadline, so it can warn again.

`TaskOverdueSweep` runs hourly on `@nestjs/schedule`, brought in with the
second job (the morning debtor lists). It reads on the **admin** connection,
because a timer has no request behind it and therefore no `app.org_id`, and RLS
would hand a tenant-scoped query nothing at all. One pass covers every
organization, which is fine because `APP_TIMEZONE` is global. A job that needs
tenant-scoped services instead runs each organization through
`TenantJobRunner`, which binds the tenant and sets `app.org_id` on its own
transaction exactly as a request does.

A finished task drops out of the band at the top of a student's profile and
appears in the Task history tab; nothing is deleted to make that happen, and
reopening brings it back.

**A task of kind `payment` belongs to a stopped student** (see **Payment stops**):
EduWay makes it and closes it, so by hand it can only be started, put back to "to
do", given to somebody else, and deleted once closed (409 for the rest). The stored
`description` is a plain fallback; the web writes it from `TaskDto.payment`.

## Roles and permissions

**Each organization has one director and everyone else holds one role.** The
director (`users.is_director`, the account created when the registration was
approved; a partial unique index allows one per organization) is unrestricted
and alone manages roles, on the director-only **Permissions** screen. A role
(`roles`, tenant-scoped) is a name plus `<menu>.<action>` strings. The platform
mirrors it: the owner (`admins.role = 'owner'`) is unrestricted, team members
hold one `admin_roles` row, managed on the dashboard's Permissions tab.

**The catalogs live in `@edu/contracts/permissions.ts`** — `ORG_PERMISSION_CATALOG`
and `PLATFORM_PERMISSION_CATALOG` — and both sides read them: the API checks the
strings, the role editor is drawn from them. Every menu has `view` (it appears,
and its content is readable — nothing more); the other actions are what a
person may *do* there. An action without its menu's `view` means nothing, and
`normalizePermissions` strips it on save, server and client alike.

**Every route declares what it needs, and an undeclared route is the
director's alone.** `@Permission('students.create')` (several = any one of
them — a list that feeds pickers on other screens names each screen that reads
it), `@AnyUser()` for the account's own profile, notifications, chat and the
small lookups every screen needs, `@DirectorOnly()` for role management.
`AccessGuard` enforces it for organization users; `PlatformAdminGuard` does the
same with `@PlatformPermissionOf(...)` for platform routes, where an undeclared
route is the owner's. Closed by default, so forgetting the decorator locks a
route rather than opening it.

**No stronger than your own** (`RolePowerService`, the owner's decision of 2026-11-26).
Holding staff rights used to mean handing out any role — "Full access" to yourself
included. Now a person may give only a role whose permissions are all ones they hold,
never change their own role, and edit, disable or reset the password of only someone
whose role is no stronger than theirs; teacher sign-ins follow the same rule. The director
is above everyone and alone touches the director. A role keeps only the permissions its
kind of organization has (no school menus at a centre, no centre-only actions at a school).

**Grants are read from the role on every request** (`loadPrincipal` joins the
role; `principal.grants` is `{ all, permissions }`), so a role edited this
minute applies this minute — there is no token to re-issue. An account with no
role and not the director gets nothing, never everything. Services that scope
data by permission read `can(principal.grants, ...)`: tasks (`tasks.viewAll`)
and leads (`crm.viewAll` — without it a person sees only leads assigned to
them).

**The interface hides what the role does not allow** — menus, routes
(`RequirePermission` in `router/guards.tsx`, which sends a person to the first
page their role opens, or `/no-access`), and every create/edit/delete button
(`useCan()` from `lib/permissions.ts`). Screens where a whole area is
view-only (Settings, a lesson's register and marks) wrap it in a disabled
`<fieldset>`. A detail panel that loads a part the role cannot read — a
student's payments without `payments.view` — gets it empty (`orEmpty` in the
detail hooks) instead of failing the panel. Hiding is a convenience; the
server is the guard.

**Nobody lost access on upgrade.** The Roles migration made, per
organization, "Full access" (every admin but the director), "Staff member"
(what a member could do before: all but handing out tasks and seeing others'),
and "Teacher" (at a school the teacher screens; at a centre only "My lessons"). New
organizations get the same three from `modules/roles/default-roles.ts`. Their `code` lets the
interface translate the name until the director renames it. Existing CRM
members got "CRM member" (`crm.view`, `crm.update`, `crm.comment`).

## Contracts

**A template is the organization's own Word file** with placeholders in single
braces — `{studentfullname}`, `{parentfullname}` (the list is
`CONTRACT_PLACEHOLDERS` in `@edu/contracts/documents.ts`; a new one is an entry
there plus its value in `ContractsService.valuesFor`). docxtemplater fills them
even when Word has split one across formatting runs. An upload is checked when it
arrives — a real .docx, under 5 MB, every brace closed — and refused with
docxtemplater's own explanation. A placeholder the system does not know is left
visible as written in the contract, never silently blanked, and the Contracts
screen lists such placeholders on the template. The "download sample" button
builds a small .docx in code (`sampleTemplate`), in the reader's language.

**A template is a ready-made contract for a class and subject**: a title, its own
Word file, and — in a private school — a specific class (`class_id`, 2-A of one
year) and a school subject (`subject_id`), or — in a course centre, which has no
classes — a subject from its settings list (`subject_name`, text). Both links are
SET NULL, so deleting a class leaves the contract unmatched rather than gone.
`GET /students/:id/contract-options` returns every ready-made contract with
`matches` (the student's open class, or one of a centre student's subjects) and
matching ones first; the dialog adds a title search. Nothing is hidden, so a
student between classes can still be given any contract.

**A student contract keeps its own filled-in file** (`student_contracts.docx`,
and `pdf`), plus the values used and the template's title, class and subject names. Nothing is re-rendered
later, so editing or deleting the template never changes a contract already
signed. Files live in Postgres (`bytea`, `select: false`) rather than object
storage: they are small and tenant-owned, so RLS guards them like any other row.
`pdf_ready` is a generated column, so lists know without loading the file.

**PDF comes from Gotenberg** (LibreOffice behind HTTP), the `converter` container
on the internal network with no published port, like the camera gateway;
`DOCUMENT_CONVERTER_URL` is in compose. The PDF is attempted when the contract is
made; if the converter is down the contract is still made, downloads as Word, and
the PDF is made and kept on its first download. Permissions: the Contracts menu
(`contracts.*`) manages templates; `students.contracts` makes and deletes them on
a student; anyone who can see the student can download.

## Sales CRM (platform dashboard)

The platform's own pipeline for people who answered an Instagram advert: the
**CRM** and **Team** tabs of the admin dashboard (`pages/admin/Crm.tsx`,
`Team.tsx`), `modules/crm/`. Nothing in it belongs to a customer organization,
so `leads`, `lead_statuses`, `lead_campaigns` and `lead_comments` carry no
`organization_id`, have no RLS, and `crm_app` is **revoked** from them — they
are reached only through the admin connection.

**Platform accounts follow platform roles** (see **Roles and permissions**):
each CRM action is a permission — `crm.update` (status), `crm.comment`,
`crm.assign`, `crm.delete`, `crm.statuses`, `crm.campaigns`. Without
`crm.viewAll` a person sees only the leads assigned to them, and a lead
somebody else holds answers *not found*, not *forbidden*. The per-status and
per-campaign counts (`CrmService.countBy`) follow the same rule — they once
counted the whole pipeline, so a member's status chips showed everybody's leads. New leads notify the
owner and everyone whose role has `crm.viewAll`.

**A lead becomes a customer on the owner's word.** `POST /crm/leads/:id/organization`
declares no permission on purpose — an undeclared platform route is the owner's
alone, so no role can ever be given it, however much of the CRM it opens. It makes
the organization exactly as approving a registration does: both call
`OrganizationProvisioningService` (organization, director with a one-time password,
default roles, settings) inside their own transaction, and send the sign-in SMS only
after COMMIT. The lead row is locked first and `leads.organization_id` set, so a
second click is refused and the lead shows "Organization created"; its status is
left alone. The lead has no organization name or language, so the dialog asks for
them, prefilling the rest from the lead.

**Statuses are rows the owner edits.** Exactly one is the default (partial
unique index) and new leads start there; a status with leads, or the default,
cannot be deleted (the API says why). A campaign's `code` is never edited — it
is already printed in live adverts. The advert link is built in the browser from
`window.location.origin` (`/apply?c=<code>&utm_*`), so test shows test links and
production production, with nothing to configure.

**Intake is `POST /api/leads`, public.** Throttled, honeypot field `website`,
and a repeat of the same phone within ten minutes is dropped — all of them
answer the same empty success, so a script learns nothing. Notifications are
fired after the row is saved and not awaited: an outage at Telegram must never
make a customer see an error. New leads notify every owner in-app and post
plain text (never Markdown: a stranger's `_` makes Telegram reject the whole
message) to the leads group — `telegram_settings.leads_chat_id`, set by the owner
on the Telegram tab (`TELEGRAM_LEADS_CHAT_ID` is only the fallback), with the
bot *New leads* is on (see **Telegram bots**). Nothing said in that group reaches a customer;
if live chat posts there too, a reply to a visitor's message does and a reply to a lead still
does not. **A website sign-up (`POST /api/registrations`) is posted to the same
group** (the owner's request of 2026-11-28), though it stays a registration
request and does not become a lead. Both messages are built in
`integrations/telegram/leads-group.messages.ts` and open with a `Source:` line:
the advert and campaign, or "Website sign-up form", plus the site it arrived on
(`requestHost`), because test and production may post with the same bot.

## Telegram bots

**A bot is added once and switched on for what it is for** (the owner's design of
2026-12-12, work item #16, `board/designs/telegram-bots-page.md`), by the owner alone, on the
admin dashboard's *Telegram botlar* tab (`pages/admin/TelegramBots.tsx`; undeclared platform
routes, so no role can be given it). A bot is a row of `telegram_bots`: its token, pasted once,
write-only and AES-256-GCM encrypted, checked with Telegram's `getMe` before it is kept, and its
@name. No endpoint ever returns a token. `telegram_functions` says which bot each of the five
functions (`TELEGRAM_FUNCTIONS`) is on — **one bot at a time**, and one bot may do several:
**support** (live chat to a group, answered by reply), **leads** (new leads to a group),
**debtors**, **attendance** and **miniapp** (below). A row with no bot is switched off; *no row*
means nobody ever decided, and then support and leads use `TELEGRAM_BOT_TOKEN` (the page calls
that bot `env`; the first change on the page saves it as a real one, `adoptEnv`, and the variable
is not read again). The group IDs belong to the function, in `telegram_settings`, and stay when
it moves. Adding a bot that is here already is refused, unless the token is new (the old one
revoked in @BotFather): then it replaces the old one and the functions stay on.

**A switch is true in Telegram before it is saved** (`TelegramBotsService.setFunction`). A
function that receives messages (all but leads) points the bot's webhook at the host the owner is
using; the Mini App sets the menu button; off, moved or removed undoes both, the webhook only
once nothing left on that bot receives, and **only if they point at this site**. Telegram not
answering, or refusing, changes nothing here. **Whatever a switch would take from somebody comes
back as a warning first** (`TelegramSwitchWarningDto`), and nothing happens until the request is
repeated with each of its `needs` in `confirmed`: `move` (it leaves another bot), `reconnect`
(people are connected to another bot), `webhook` and `menuButton` (another site has them). A
change that takes something new from somebody adds a `need`; it never just happens.

**A bot has one webhook, `/api/integrations/telegram/webhook/<bot id>`** (the id is
the token's part before the colon), with the shared secret, so one handler tells the bots apart
and offers an update to everything its bot does; the bare `/webhook` is where the live-chat bot
was registered before there were several. **Test and production share @eduwayerpbot** (the owner's
decision) and have separate databases, so each site's page shows its own bots, and the card says
whether the messages arrive on this site or which other one, with *Connect to this site* to take
them. Sending works from both regardless. `TELEGRAM_API_URL` exists only to point local tests at
a fake Telegram.

**A bot cannot write to someone who never started it**, so each linked director and teacher has
`bot_ids`: the bots (Telegram's numeric ids) that Telegram account has started
(`TelegramService.started`, on any private message to a centres' bot). **Debtors and attendance
may be two bots, and the link is still one.** On one bot nothing differs from before. When a
function goes to a bot somebody has not started, the page warns the owner first with how many
teachers, directors and group chats it concerns; that person's profile window says which bot now
does what, with a button that opens it, and pressing Start there is all it takes — no new code;
until then their attendance news comes to the EduWay bell alone, never to nowhere. The old bot
answers a linked teacher, and a teacher's code, with a button to the attendance bot; a director's
menu holds what that bot does and a button to the other. The group chats cannot be asked: the new
bot has to be added to each, and the warning says so. Moving a function back needs nobody to
reconnect.

**A Telegram message number means nothing on its own**: a supergroup counts its own, and in a
small group each bot does, so `chat_messages` keeps it with whose it is (`telegram_source`,
`TelegramService.sourceOf`). A staff reply is matched on both; on the number alone, live chat
moved to another bot or group would sooner or later answer the wrong school. The column is never
selected: those rows go to the visitor as they are.

**Every post to a group follows it when it becomes a supergroup** (2026-12-14, work item
#20): live chat, new leads and sign-ups, the debtors lists and the parents' tables. Telegram
refuses the old id and names the new one; the new id is saved and the refused post sent once
more, never twice (`TelegramService.post`). It is saved only while the old id is still the
one set, and the post goes to whatever is set by then, so a group somebody has just chosen
stays. Live chat and leads move together when they share the group, whichever hears of it
first, and only the support group gets the note. A centre's group posts through
`CourseChatsService.post`: every group **of that centre** with the old id moves at once, in
both columns (`telegram_chat_id`, `parents_chat_id`), and another centre's follows on its own
refused post. Only the refused part of a long list or table is repeated. It never goes
through `CoursesService.update`, which takes a changed chat for a new one and would send the
day's list or table again. For the same reason the group form sends a chat id only when it was
changed there: a form opened before the group moved would put the old id back. A new kind of
post to a group uses one of these two, never `send` on its own.

The old one-slot-per-job columns of `telegram_settings` (`legacy…` in the entity) are still there,
unread, because the migration runs while the previous version is still serving; removing a bot
clears its copy. The next migration in this area should drop them.

**The debtors bot.** Anything said to it privately gets three language buttons;
a press gets the setup steps in that language (`telegramBot.instructions`): add the
bot to the group's Telegram chat and type that chat's id — found with @userinfobot
(start it, choose groups, pick the group; the owner's choice) — into *Telegram guruh ID*
on the group form, where a blue *Botni ishga tushirish* button opens the bot —
@eduwayerpbot (`DEFAULT_DEBTORS_BOT`) while debtors is off, so it is always
there. In
groups it says nothing. **Every day at the centre's time (`settings.debtors_time`, 10:00 until its director changes it, `APP_TIMEZONE`)**
`DebtorsTelegramSweep` posts each centre group's `GET /debtors/warnings` list to its
chat: "Qarzdorlar / Должники", the group, then *name — month(s) in one word — sum
so'm* (the owner's format; plain text, never phone numbers). A group nobody owes
in gets nothing. It checks every five minutes and stamps
`courses.telegram_debtors_sent_on`, so a server down at 10:00 sends when it is
back and a restart never sends twice; a group is done once Telegram has answered,
even with a refusal, and only a request that got no answer is tried again.
Changing a group's chat clears the stamp. **Course centres only**: a school's group
has no Telegram field (the owner's decision).

**A centre's director runs the bot from Telegram** (`DebtorsBotDirectorService`, the
owner's decisions of 2026-11-27). In their profile window (director of a course centre
only; `DirectorBotPanel`, `GET/PATCH /debtors-bot`, `POST /debtors-bot/code`,
`DELETE /debtors-bot/link`) they take a one-time code — 8 characters, 10 minutes, stored
hashed in `debtors_bot_links`, dead once used — and send it to the bot, or open the
`t.me/<bot>?start=<code>` link that fills it in. That Telegram account then speaks for
the centre: one account per centre (linking again replaces it; a Telegram account speaks
for one centre), checked again on every message and button — still the active director
of an active centre, or the chat is anyone's. The bot gives it a menu: post a group's
list in that group's chat now, or every group's (the same list as the automatic one,
which keeps its own daily stamp); the sending time, as hour buttons 07:00–21:00 or any
`HH:MM` typed as a message, and the on/off switch for the automatic lists
(`settings.debtors_time` / `debtors_auto`, one for the whole centre, also editable in the
profile window — last change wins; the sweep posts a centre's lists once its time has
come, and not at all while switched off); and statistics — a month (this one first,
stepping back) by student: paid in full, partly, not at all, with billed, collected and
owed sums from the timeline engine, plus "so far": what Debtors' Jami shows. The bot
registers these controls with `TelegramBotsService.useDirectorControls`, which sees a
private message or a `d:` button first; then a linked teacher's controls (`useTeacherControls`,
see **Attendance discipline**, which also adds the director's *Davomat hisoboti* button);
everyone else still gets the language buttons (a bot that does attendance and not debtors
then explains itself with `attendanceBot.instructions`).

**The Mini App bot opens the website inside Telegram** (the owner's decisions of
2026-12-10). **Test and production each have a bot of their own**, which the owner makes
in @BotFather and adds on that site's dashboard; agents never handle the tokens.
Switching *Mini App* on registers the webhook as the other functions do, and sets the
bot's menu button (`setChatMenuButton`, `web_app`, labelled "EduWay") to
`https://<the host the owner is using>/login` (`MINI_APP_PATH`): sign-in, which sends
someone already signed in on to their first page — the root is the public front page,
an advert and an extra tap away from work. It also sets `/start` and the bot's
descriptions in Uzbek (the default), Russian and English, best effort. The card shows
the menu button as Telegram reports it (`getChatMenuButton`), "this site" or another,
like the webhook line. Anything said to the bot privately gets a short greeting with an
"Open EduWay" `web_app` button (the menu button's own address) in the language the
person's Telegram is in, Uzbek for any other, and buttons (`m:lang:`) to read it in the
other two; in groups it says nothing. The webhook offers an update to debtors and
attendance first, then the Mini App, then live chat, so one bot given both debtors and the
Mini App answers private messages as the debtors bot (its menu button still opens the
site). **Sign-in is phone and password, as on the website** (the owner's decision): no
Telegram-account linking, and `initData` is never used to sign anyone in. The Mini App
is the website, with the same accounts and permissions.

## Attendance discipline

**Course centres only** (the owner's scope of 2026-12-12, work item #15: "this all changes are
for centers part for now"). Reminders, the 21:00 lock, the parents' tables, the director's
skipped list and the monthly report never touch a school: the sweep picks only active
`course_center` organizations, `/my-telegram` is `@CentreOnly()`, a school's group form drops
the two new fields, and a teacher's page shows no Telegram line there. The times are fixed
for every centre (`ATTENDANCE_EVENING_AT` 20:30, `ATTENDANCE_CLOSES_AT` 21:00,
`ATTENDANCE_REMIND_AFTER_MINUTES` 10 in `@edu/contracts/schedules.ts`).

**The 21:00 lock is for teacher accounts only** (`users.role === 'teacher'`;
`schedules/attendance-close.ts`). A lesson's register closes at 21:00 on its own date, and
every earlier day is closed; a lesson that **starts** at 21:00 or later closes at 24:00 and is
left out of the 21:00 close, the parents' table and the skipped list (one that only ends
after 21:00 still closes at 21:00). The director, "Full access" and every other staff
account can still take or correct any day — there is no permission for it, the rule is the
account's kind. `CourseLessonsService.saveAttendance` refuses with 403 `attendance.closed`
(inside the clash lock, after resolving the lesson), and the lesson detail and
`/my-lessons` carry `attendanceClosesAt` and `attendanceClosed` so the web (and the mobile
app, see `board/contracts/mobile-api.md`) can show the lock without its own clock.

**Reminders** (`attendance/attendance-reminders.ts`, pure): a lesson not taken 10 minutes
after its end gets one reminder, except the day's last lesson, whose reminder is the day
reminder listing everything still untaken (so a one-lesson day gets one message); from 20:30
to 21:00 one evening notice to every teacher with lessons replaces both (it says "all taken"
when they are). Who taught is the lesson's own teacher from `LessonCalendarService`, so a
moved lesson or a substitute is reminded on the right day to the right person. Each goes to
the EduWay bell always (`attendance.*` notifications, linking `/my-lessons`) and to Telegram
when the teacher linked it and started the attendance bot, with an "Open EduWay" button when
this site's Mini App is on. **Attendance is a bot function of its own** (see **Telegram bots**):
with it off, everything here comes to the bell alone and no picture goes to parents.

**At 21:00 the day closes** (`AttendanceDayService.close`, under the clash lock, once per
date): every lesson that closes with the day is written to `attendance_checks` as on time
(its register taken by then) or skipped. Then each group whose lessons that day were all on
time and which has a parents' chat (`courses.parents_chat_id`, *Ota-onalar Telegram guruhi
ID*, beside *Hisobot tili* `courses.report_language` on the centre's group form) gets its
table as a PNG in its report language; then the director gets the skipped list, in the
attendance bot if linked and started, and in the bell. A skipped lesson saved later stays skipped and gains
`filled_at`/`filled_by_*`, shown as "filled later". A day is only closed on its own date: a
server down from 21:00 to midnight never closes that day.

**Everything that goes out is stamped** in `attendance_notices` (`UNIQUE (organization_id,
key)`: `lesson:<session>:<originalDate>`, `day:<teacher>:<date>`, `evening:<teacher>:<date>`,
`close:<date>`, `parents:<course>:<date>`, `director:<date>`), so a restart never sends twice
and a server back the same evening catches up. As with the debtors lists, a message counts
once Telegram answered, even with a refusal; one that got no answer (and its bell) is tried
on the next tick. Changing a group's parents' chat drops that day's `parents:` stamp.
`AttendanceSweep` looks 10 s after start and then every `ATTENDANCE_TICK_MS` (a minute), and
works each centre through `TenantJobRunner`.

**The table picture is drawn on the server without a browser**: `@napi-rs/canvas` (prebuilt
for Windows and for `node:22-alpine`'s musl) with the bundled Noto Sans in
`apps/api/src/assets/fonts/` (OFL; Latin, Cyrillic and `‘`/`’`), copied to `dist/assets` by
`nest-cli.json`'s `assets`. Do not rely on system fonts: the Alpine image has none.
`attendance-report.image.ts` draws 30 students a picture; `columnsFor` is where a readiness
column goes later.

**A teacher links Telegram with a one-time code** (`TeacherBotService`, `/my-telegram`,
`myLessons.view`, the profile window's `TeacherBotPanel`), exactly as the director links the
debtors bot: 8 characters, 10 minutes, stored hashed in `teacher_bot_links`, dead once used,
`t.me/<bot>?start=<code>` to fill it in. One Telegram account per teacher (linking again
replaces it); one Telegram account may serve several teacher accounts (someone teaching at
two centres), and its status reply names them all. Checked on every message — still an
active teacher account of an active centre with an active teacher record — or the chat is
anyone's again. The bot is the one attendance is on; its webhook offers a message to the
director's controls, then the teacher's (`useTeacherControls`), then the language buttons.
While attendance is off there is no code to take (409 `teacherBot.off`), and the window says why.
A linked teacher's message gets their status; replies are in their EduWay language, else
their Telegram's. The director sees each teacher's link on the teacher's page.

**The director's monthly report** is the attendance bot's *📅 Davomat hisoboti* button (`d:att`):
per teacher, lessons closed and skipped that month, then each skipped lesson with "filled
later", paged under Telegram's limit, stepping back by month.

**Local checks drive a day with a fake clock**: `DEV_CLOCK_FILE` (refused in production) is a
file holding one ISO instant that `ClockService.now()` returns while it exists, and
`ATTENDANCE_TICK_MS=2000` makes the sweep quick; `TELEGRAM_API_URL` points the bots at a fake
Telegram. The seed does not reset `telegram_settings`, `telegram_bots` or `telegram_functions`:
clear any fake bot after.

## Payment stops

**Course centres only** (the owner's decisions of 2026-12-14, work item #21). A student with a
late fee is **stopped in that group**: tagged in its list, left off its register, with a task
for staff. He studies again once everything late is paid, when staff let him continue without
paying, or for some days of extra time. Fees go on as before, and the debt stays in Debtors.

**Who is late is exactly the Debtors rule**: `lateMonths` (`finance/late-months.ts`), which is
`isLate` from `@edu/finance` (see **Money**). Never write a second one. A part payment is still late; older months count too. Only
an active enrolment in a group running today stops anyone (`groupPhase`).

- **A case** (`payment_stops`) is one student in one group from the first stop to its end, and
  one task (`tasks.kind = 'payment'`); at most one is open per enrolment. `outcome`: `paid`
  (nothing late any more, whatever the reason), `continued`, `left`, `off`. It keeps the
  group's name, the teachers and what was owed, so a closed task still says it after the group
  is gone. "Extra time" is no state of its own: a case whose student is not stopped now.
- **The days** are `payment_stop_periods` (`stopped_on`, `resumed_on`: that day he studies).
  A register asks them for **its own date**, so an old lesson keeps its students.
- **Continue** sets `enrollments.stops_forgiven_month` to the newest late month. Months up to
  it never stop him in that enrolment again; a later one does. It is cleared when he leaves.
- **Extra time** runs through the chosen day (today to 60 days ahead) and covers whatever falls
  late meanwhile. Then the same case and task stop him again, and the task's holder is told.

**Stopping happens once a day, in the night; letting back happens at once.** `PaymentStopsSweep`
looks 15 s after start and then every `PAYMENT_STOPS_TICK_MS` (5 minutes), and works each active
centre through `TenantJobRunner`. The day is stamped in `settings.payment_stops_checked_on`, so
a restart does not do it twice and a server that was down does it once. A centre's first stop
day (`payment_stops_from`) is the day after the next 5th after the release, or after switching it
on again. The other ticks only let back. Each person with new tasks gets one bell message a
night with the number (`task.payment_stops`); the night writes no activity lines.

**A new way of clearing a debt must call `PaymentStopsService.refresh(scope)`** in the same
transaction, after its own rows are written. Today: payments, discounts, an enrolment or a group
changed, a group's dates following its schedules, lessons worked out again or a missed one's
charge, the Oylik/Kunlik switch. `leave(scope)` goes before an enrolment's or a group's rows are
deleted. A forgotten call is healed by the next tick, so it shows as a few minutes' delay.
`refresh` never stops anyone.

**Lock order**: the settings row, then payment, clash or enrolment rows, then the centre's
advisory lock (`payment_stops:<org>`, taken inside the service), then cases and tasks. Take
nothing from an earlier step while holding a later one.

**The register** lists them apart (`LessonDetailDto.stoppedStudents`, not `students`). A
save that names one is refused (400, with the name), and nobody is written absent for him, so he
is not in the parents' table and a teacher paid per student gets nothing for him. An unmarked
lesson on a stopped day reads "Stopped" in his calendar.

**Access.** Both buttons need `groups.resume` ("Full access" has it, "Staff member" does not;
never offered in a school's editor). The switch and the person who gets the tasks (the director
while nobody is picked) are `/settings/payment-stops`, under `settings.billing`. What is owed
and for which months goes out only to someone with `payments.view` or `debtors.view`
(`sees-money.ts`): the web writes it when it came and never works it out. Lists carry at most
200 ordinary and 500 payment tasks, so a night's tasks never push out the rest.

**The web** keeps all of it in `components/payment-stops/` and `lib/paymentStops.ts`: the tag
(reason on hover, focus and tap; written under it below 640 px), the two dialogs, which belong
to the page because the row goes away, the task row and the Settings card. `FINANCE_KEYS`
includes the tasks, so a payment anywhere clears the tag and the task. Every field is optional
to the web: an older API sends none of them.

**Local checks** use the fake clock (`DEV_CLOCK_FILE`) and `PAYMENT_STOPS_TICK_MS=2000`.

## Moving a student

**Course centres only, web only** (the owner's decisions of 2026-12-17, work item #23,
`board/designs/move-student.md`). "Move to another group" in a student row's ⋮ menu on the
group page, for whoever may add and remove students (`groups.enroll`; no permission of its
own). `POST /enrollments/:id/move/preview` gives the window's sums and changes nothing;
`POST /enrollments/:id/move` does it (`MoveStudentService`, `@CentreOnly()`), both with
`MoveStudentInput` (`lastDay`, `courseId`, `discountIds`, `keepOwnFee`). Several students at
once, and moves planned for later, are not offered.

**What it does, in one transaction.** The old enrolment ends on the last day (`withdrawn`,
`ended_on`, `ended_by_move`, `moved_to_course_id`), a new one starts the next day or when the
new group starts (`started_by_move`), the ticked discounts and own fee come along, the money
moves, the old group's payment stop ends as `left`, and `refresh` lets him back where paid.
Locks, in the **Payment stops** order: the clash lock (no register is saved for him
meanwhile), his enrolment `FOR UPDATE`, his place in the new group (`lockEnrolment`), both
groups' payment rows `FOR UPDATE`, then the stops. `record()` holds his enrolment rows `FOR SHARE` on its insert path, so a payment and a
move never cross. One activity entry on the student (`move_group`), also shown on both groups'
pages (`GET /activity` matches `metadata.fromCourseId`/`toCourseId`); its `amount` is removed
for a reader without `seesMoney`, and the web then uses the `move_group_noSum` sentence.

**Refused, keyed, in three languages:** a last day in the future or before he joined; a lesson
in the old group already marked for him after the last day (the error names the first one);
the same group; a group that has ended or ends before his start; a group he is already in; an
enrolment no longer active. A full group only warns (`GroupFullNote`).

**The month of the move is split by lessons** (decision 1): the group's price per lesson (fee ÷
its lessons that month) × its lessons up to and including the last day for the old group,
and from his first day for the new one. Lessons count whether he came or not, less those
marked *to'lanmaydi*, and are the group's lesson days, else its real lessons
(`LessonCalendarService`, passed to the engine as `lessonDates`), else every day of the
month (`splitLessonDates`). In Oylik only the moved student's split month is like this
(`moveSplit`, read from the two flags): a new student joining mid-month still pays the
whole month, and an Oylik old share counts from the month's start even if he joined that
month. Kunlik already counts this way.

**Where the money goes** is `planMove` in `@edu/finance` (pure, tested): the old group keeps
its share of the month of the move and the rest moves (paid less than the share, nothing
moves and the rest stays owed); every month paid after it moves whole and its old row is
deleted. **Each sum starts at its own month and only goes forward** (decision 3, Boss's
"forward only"): a month paid ahead never pays an earlier month's gap, and nothing ever pays
an older debt. From there it fills the new group's months in order, each up to what it
costs; the rest goes to the next month (decision 4), and never further than 12 months ahead,
where what is left stays overpaid. Nothing is created or lost, and each sum keeps its
method and its date (`paid_at`, else the row's last change). A new row's first month has no
due date, so it falls due as a late starter's.

**Old debts stay** (decision 5): a student who left by a move is billed in the old group up
to his last day in Oylik too, so the loader includes that enrolment (the latest departure
per pair, when it is Kunlik or by a move) and its owed months can still be paid there
(`record()` accepts a departed enrolment when the group is Kunlik **or** it ended by a move).
Bringing the old enrolment back clears the move flags; the money stays where it went.

**Discounts carried** are copied to the new group from his first month there. A fixed sum
the old group already took off its share of the month of the move starts there a month
later, so it comes off that month once; a percent covers both shares. One for a month
already over, or one he already holds in the new group, stays behind.

## Grading on a lesson

**Course centres only, web only for now** (the owner asked for it on 2026-12-18, work item #26,
`board/designs/lesson-grading.md`; what is marked *Boss's* there is not his decision). While
taking attendance, whoever takes it also grades each student by **categories the centre makes**
in Settings → Grading categories (*Baholash toifalari*, after the group levels): a name and the
most points, a whole number from 1 to 1000. Percent is always out of 100. A school has marks 1–5
in its journal, so `@CentreOnly()` refuses it and it sees none of this.

**Grades are part of the register.** They come in the same request as the marks
(`PUT …/lessons/:sessionId/:date/attendance`, `grading`), are saved in the same transaction by
`LessonGradesService`, which only `CourseLessonsService` calls, and so have every rule
attendance has: who may, the 21:00 close, no future lesson, stopped students, the clash lock.
A refused grade refuses the whole save. Whoever can read the lesson's register can read its
grades, and they show **nowhere else yet**: not on the student's page, in Telegram, the parents'
picture or the activity log. They change no money, salary or debt.

- **`grading` left out means "nothing said about grades"**: categories and grades stay, except
  that a student now absent or excused loses theirs. The Teacher app and pages opened before
  the deploy save like that. A list is the whole of the lesson's grading, so `[]` clears it. The
  web sends it only when its window has, or had, a category, so a window opened before a
  colleague graded the lesson does not wipe that.
- **The type is the lesson's, per category**: points or percent, for everyone. Grades are stored
  as given (18 of 20, or 88%), never converted on the server.
- **Came and late are graded, absent and excused never** (`canBeGraded`). An empty field is no
  row; 0 is a grade.
- **A lesson keeps what it was graded with**: `course_lesson_categories` copies the category's
  name and most points when it is put on the lesson, and corrections are judged by that copy.
  Editing a category in Settings changes new lessons only. Deleting one always archives it
  (`archived_at`): it leaves Settings and the + menu, its name is free again, and lessons that
  have it still show it and can be corrected, but it cannot be put on another lesson.

**The rules are in `@edu/core`'s `grading.ts`** (limit, whole numbers, who is graded,
conversion), with tests, and the API and the window both use them. Converting loses (333 of 500
is 67%, and 67% of 500 is 335), so the window keeps every grade as it was typed, with its type,
and only shows it converted (`gradeAs`): switching back gives the typed number.

**Who reads the list.** `GET /grading-categories` is open to `settings.view` and to whoever takes
attendance (`groups.attendance`, `myLessons.attendance`), because the + button needs it; changing
it is `settings.update`. Names are compared without case in the service, under an advisory lock,
because the database's `lower()` depends on its locale and may leave Cyrillic alone; the partial
unique index is the last guard. With no category yet, only someone with `settings.update` sees
the + button.

**The window** (`AttendanceWindow`) is the ordinary one until a lesson has a category. Then it is
1024 px wide and `GradingRegister` draws a table, one column per category; below 640 px the same
table lays each student's fields under the marks. Saved, `GradedSummary` lists everyone. Marks
and their details are one set of components for both registers (`schedule/marks.tsx`). A refused
save says why in the window's foot, beside the button, where it is seen however long the group is.

## The type of a lesson

**Course centres only, web only for now** (the owner asked for it on 2026-12-18, work item #27,
`board/designs/lesson-types.md`, which keeps his decisions apart from Boss's). Whoever takes
attendance chooses the lesson's type. Every centre starts with two, **Dars** and **Imtihon**; Dars
is the default; more are added only in Settings → Lesson types (*Dars turlari*, after Grading
categories), with `settings.update`. A type is only a label: it changes no money, salary, debt or
grade, and shows only in the attendance window.

**`course_lesson_types` is not the schools' `lesson_types`.** That table keeps a hidden type's name
and code taken, and a school's list makes its six types whenever it finds the table empty for that
organization, so a centre's rows do not belong in it. The routes are apart too: `/lesson-types` is
`@CentreOnly()`, `/school/lesson-types` is `@SchoolOnly()`.

- **The two are made the first time a centre's list is needed** (`LessonTypesService.load`), not by
  the migration or when an organization is created. Dars is in every list that has been made, so an
  Imtihon deleted since is not made again.
- **`name` is null until one of the two is renamed**, and then it shows in the reader's language.
  `code` says which of the two a row is and never changes; `CentreLessonTypeDto.code` is set only
  while the name is still the built-in one.
- **Dars on a lesson is `course_lessons.lesson_type_id` = null**, so lessons from before, from the
  Teacher app or only moved need nothing filled in. It cannot be deleted (the database refuses it
  too), only renamed.
- **A lesson refers to its type and copies nothing** (unlike a grading category), so a new name
  shows on past lessons. Deleting archives: lessons that have the type show it and can still be
  saved with it, and no other lesson can take it.
- **Names** (`packages/core/src/lesson-types.ts`, with tests) are compared without case, and a type
  never renamed is taken by its name in all three languages: "Exam" is refused while Imtihon is
  there. Adding a deleted type's name brings that type back, its old lessons included.

**It is saved with the register** (`lessonTypeId` on `PUT …/attendance`), in the same transaction
and under the same rules. **Left out, the lesson's type stays**: the Teacher app and pages opened
before the deploy save like that, and the web sends it only when somebody picked a type in that
window, so a window opened before a colleague changed the type does not change it back. The choice
(`LessonTypeChoice`) is hidden while the lesson's own type is the only one there is.

`FloatingMenu` is what a button in that window opens, for the types and for the grading
categories: drawn over the page, kept inside the screen, driven by the arrows and closed by
Escape, a tap outside or Telegram's Back.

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

**The web image's nginx sets `Content-Security-Policy: frame-ancestors 'self'
https://web.telegram.org`** on every page (and `X-Content-Type-Options: nosniff`): no
other site may frame EduWay, and Telegram Web may, so its "Open in browser" note can show
(see **Frontend**). It is the only CSP: scripts are not restricted, because the Google Ads
tag and Telegram's script load from their own hosts. `deploy/smoke-test.sh` checks it.

Migrations run as their own stage before deploy, from compiled output inside the API
image (`npm run migration:run:prod`); the ts-node `migration:run` works only in
development. The command prints every query **with its parameters** into the job's log, so a
migration never passes a secret as one, not even an encrypted one: let Postgres copy it from
column to column.

**Test's cookies are set in its compose file**, not its `.env`: `deploy/docker-compose.test.yml`
gives the API `COOKIE_DOMAIN: ''` (test.eduway.uz alone) and `COOKIE_NAME_PREFIX: test_`,
which override the server's `.env`; CI copies the compose file to the server on every
deploy. Production's `.env` keeps `COOKIE_DOMAIN=eduway.uz` and no prefix. Never add the
two lines to the prod compose file: everyone on production would be signed out (see
**Identity**).

Full runbook, including the CI variable list and first-time setup: `deploy/README.md`.

Terminology: the UI says "Groups" but the table/type/route is `courses`/`Course`.
"Staff" are `users` rows; "Teachers" are the separate `teachers` table.
