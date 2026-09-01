# Monorepo Deploy Rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the repo's two contradictory, Supabase-era deploy stories with one CI-driven pipeline that builds `api` and `web` images, pushes them to the GitLab registry, and deploys `test` and `prod` stacks behind the host's central Caddy.

**Architecture:** GitLab CI builds both images and pushes them to the registry. Deploy jobs SSH to the VPS, render the server's `.env` from `APP_*` CI variables, ship the compose file, and `pull && up -d`. Both stacks join the external `caddy_net` network and are reached by network alias — nothing publishes a host port. Migrations run from compiled output inside the API image, as their own pipeline stage before deploy.

**Tech Stack:** pnpm 11.24.0 workspaces + Turborepo, NestJS + TypeORM, Vite/React SPA, Docker + Compose, Caddy 2, GitLab CI, Postgres 16.

**Spec:** [docs/superpowers/specs/2026-08-31-monorepo-deploy-rework-design.md](../specs/2026-08-31-monorepo-deploy-rework-design.md)

## Global Constraints

Every task's requirements implicitly include these. Values are copied verbatim from the spec.

- **Package manager is pnpm 11.24.0.** npm and yarn will not work. There is no `package-lock.json`.
- **Node floor is `>=22`** (`package.json` `engines`). The `ielts-mock` reference uses Node 20; that is wrong here.
- **Dockerfiles use `node:22-alpine`.** The CI `build` job uses `node:22-bookworm-slim` instead — `@node-rs/argon2` arrives as a platform-specific optional dependency and there is no reason to take musl risk in a job that only runs build/lint/typecheck.
- **Caddy, never nginx.** This applies to the web image's runtime stage and to the host's central proxy.
- **No service publishes a host port.** The central Caddy reaches containers by network alias over the external `caddy_net` network.
- **Network aliases are exactly:** `eduway-api-prod`, `eduway-web-prod`, `eduway-api-test`, `eduway-web-test`.
- **`COMPOSE_PROJECT_NAME` is exactly:** `eduway-prod` / `eduway-test`.
- **Image pruning must be `docker image prune -f --filter until=168h`** — dangling-only. Never `-a`. This host serves other projects and `-a` deletes their rollback images.
- **No `seed` stage.** The seed creates demo orgs with `seed-password-123` and has no production guard.
- **`APP_TIMEZONE` is set in the compose `environment:` block, never as a CI variable.** The `sed 's/^APP_//'` renderer would rewrite it to `TIMEZONE`.
- **The `web` image takes no build args.** `apps/web/src/api/http.ts:3` is `const BASE = '/api'` and `import.meta.env` is unused in `apps/web/src`.
- **`COOKIE_SECURE` must be `true` in production** — `apps/api/src/config/env.ts:110` refuses to boot otherwise.
- **The quality gate is `pnpm turbo run build lint typecheck`** — all 15 tasks, no `allow_failure`.
- **There is no test runner in this repo.** Verification is `docker build`, `caddy validate`, `docker compose config`, `deploy/smoke-test.sh`, and the turbo gate. Each task below still follows a strict watch-it-fail → change → watch-it-pass → commit cycle using those tools.

---

### Task 1: Production migration runner

The API image cannot run migrations today. `migration:run` shells out to `typeorm-ts-node-commonjs`, but `ts-node` is a devDependency and the runtime image is a `pnpm deploy --prod` install. Separately, the Dockerfile copies raw `src/database/migrations/*.ts` while its own comment claims migrations run from compiled output. This task makes the `migrate` CI stage possible at all.

**Files:**
- Modify: `apps/api/package.json` (scripts block, after line 16)
- Modify: `apps/api/Dockerfile:43-44` (remove the stale COPY)

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `npm run migration:run:prod` and `npm run migration:revert:prod`, runnable inside the API image with no pnpm and no ts-node. Task 4's `.migrate_base` invokes `npm run migration:run:prod`; Task 5's runbook documents `npm run migration:revert:prod`.

- [ ] **Step 1: Build the current API image so the failure is observable**

```bash
docker build -f apps/api/Dockerfile -t eduway-api:local .
```

Expected: builds successfully. The bug is at runtime, not build time.

- [ ] **Step 2: Run the migration script and watch both failures**

```bash
docker run --rm eduway-api:local npm run migration:run:prod
docker run --rm eduway-api:local npm run migration:run
```

Expected: the first fails with `Missing script: "migration:run:prod"`. The second fails too — `pnpm: not found` (the runtime stage never runs `corepack enable`). This is the gap being closed.

- [ ] **Step 3: Confirm the stale COPY ships unusable TypeScript**

```bash
docker run --rm --entrypoint sh eduway-api:local -c "ls src/database/migrations && ls dist/database/migrations"
```

Expected: `src/database/migrations` holds `.ts` files that nothing in the image can execute, while `dist/database/migrations` holds the compiled `.js` the DataSource actually loads.

- [ ] **Step 4: Add the two production scripts**

In `apps/api/package.json`, immediately after the `"migration:generate"` line, add:

```json
    "migration:run:prod": "typeorm migration:run -d dist/database/data-source.js",
    "migration:revert:prod": "typeorm migration:revert -d dist/database/data-source.js",
```

Do **not** prefix these with `pnpm`. The runtime stage has no corepack, but `node:22-alpine` ships `npm`, and `typeorm` is a runtime dependency so `npm run` finds `node_modules/.bin/typeorm` on PATH.

- [ ] **Step 5: Delete the stale migrations COPY**

In `apps/api/Dockerfile`, remove these two lines:

```dockerfile
# Migrations are run from the compiled output, not ts-node.
COPY --from=builder /repo/apps/api/src/database/migrations ./src/database/migrations
```

`nest build` compiles with `rootDir: ./src`, `outDir: ./dist`, so `src/database/data-source.ts` becomes `dist/database/data-source.js`. That file imports the migrations barrel, and `src/database/migrations/index.ts` is an explicit static list — not a glob — so the compiled `dist/database/migrations/index.js` registers all three classes in order.

- [ ] **Step 6: Rebuild and run the migrations against a clean database**

```bash
pnpm db:reset
docker build -f apps/api/Dockerfile -t eduway-api:local .
docker run --rm --network feruz_default \
  -e DATABASE_MIGRATION_URL=postgres://postgres:postgres@db:5432/crm \
  -e DB_APP_PASSWORD=crm_app \
  -e DB_ADMIN_PASSWORD=crm_admin \
  eduway-api:local npm run migration:run:prod
```

Join the compose network and address the database by service name. Do **not** use
`host.docker.internal:5433`: on some machines a native Postgres on the host shadows
the published port from inside Docker's network and the run dies with `28P01
password authentication failed`. Service-name addressing is also the path production
uses. Confirm the network name with
`docker inspect edu_crm_db --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}'`.

Expected: three migrations execute — `Extensions1787900000000`, `InitialSchema1787905432009`, `Constraints1787905500000` — and the command exits 0.

`DB_APP_PASSWORD` and `DB_ADMIN_PASSWORD` are required: `apps/api/src/database/migrations/1787900000000-Extensions.ts:29-30` reads them to create the `crm_app` and `crm_admin` roles.

- [ ] **Step 7: Verify the roles were actually created**

```bash
pnpm db:psql -c "\du crm_app" -c "\du crm_admin"
```

Expected: both roles are listed, and neither has `Bypass RLS`.

- [ ] **Step 8: Verify the runner is idempotent**

```bash
docker run --rm \
  -e DATABASE_MIGRATION_URL=postgres://postgres:postgres@host.docker.internal:5433/crm \
  eduway-api:local npm run migration:run:prod
```

Expected: `No migrations are pending`, exit 0. A re-run of the CI `migrate` stage must be harmless.

- [ ] **Step 9: Commit**

```bash
git add apps/api/package.json apps/api/Dockerfile
git commit -m "Make migrations runnable in the production image

migration:run went through typeorm-ts-node-commonjs, but ts-node is a
devDependency and the runtime stage is a pnpm deploy --prod install, so
the CI migrate stage had nothing it could actually call. Add compiled-output
variants that shell out to the typeorm binary directly and avoid pnpm, which
the runtime stage never enables.

Drop the COPY of src/database/migrations while here: it shipped raw
TypeScript the image cannot execute, directly contradicting the comment
above it. The migrations barrel is an explicit static list, so the compiled
dist/database/migrations is already complete and correctly ordered."
```

---

### Task 2: Web image becomes a real HTTP server

The web Dockerfile currently ends in `FROM scratch AS export`, which produces a bundle to copy out to the host — that cannot be reverse-proxied by name. The `caddy_net` + alias decision requires web to be a real HTTP container.

**Files:**
- Modify: `apps/web/Dockerfile` (replace the final stage, lines 21-23)
- Modify: `.dockerignore` (full rewrite — monorepo-aware)
- Modify: `deploy/smoke-test.sh` (header comments only; the assertions are unchanged and still correct)
- Read only, do not edit: `deploy/Caddyfile.web`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: an image whose runtime stage serves the SPA on port 80 via Caddy, built with `docker build -f apps/web/Dockerfile .` from the repo root and taking **no** build args. Task 3's compose files reference it as `${WEB_IMAGE}`; Task 4's `images` job builds and pushes it.

- [ ] **Step 1: Confirm the current image cannot serve HTTP**

```bash
docker build -f apps/web/Dockerfile -t eduway-web:local .
docker run --rm -d -p 8080:80 --name eduway-smoke eduway-web:local
```

Expected: the build succeeds but `docker run` fails — a `scratch` image has no entrypoint and no shell, so there is nothing to execute. This is the gap being closed.

- [ ] **Step 2: Clean up the failed container if one was created**

```bash
docker rm -f eduway-smoke 2>/dev/null || true
```

- [ ] **Step 3: Replace the export stage with a Caddy runtime stage**

In `apps/web/Dockerfile`, replace these three lines:

```dockerfile
# The output is copied out to the host, where Caddy serves it.
FROM scratch AS export
COPY --from=builder /repo/apps/web/dist /
```

with:

```dockerfile
# ── runtime ─────────────────────────────────────────────────────────────────
# Caddy, not nginx: the whole deployment is Caddy-fronted and this config
# already exists. TLS is terminated by the central Caddy on the host, so this
# one serves plain HTTP on :80 — see deploy/Caddyfile.web for the SPA fallback
# and the cache-header ordering trap it works around.
FROM caddy:2-alpine AS runtime
COPY deploy/Caddyfile.web /etc/caddy/Caddyfile
COPY --from=builder /repo/apps/web/dist /srv
EXPOSE 80
```

Also update the file's first line comment from `# The web app is a static bundle; this image only exists to produce it.` to `# The web app is a static bundle, served by Caddy on :80.`

No `ARG`/`ENV` lines are added. The bundle is environment-independent.

- [ ] **Step 4: Rewrite `.dockerignore` to be monorepo-aware**

The current file predates the monorepo: `dist` only matches the repo root, so a stale `apps/web/dist` or `packages/*/dist` on the host leaks into the build context and can overwrite freshly built output. Replace the whole file with:

```
node_modules
**/node_modules
dist
**/dist
build
.git
.gitignore
.turbo
**/.turbo
*.tsbuildinfo
**/*.tsbuildinfo
.claude
.bolt
.vscode
docs
*.log
.env
.env.*
!.env.example
```

`deploy/` is deliberately **not** excluded — the web runtime stage copies `deploy/Caddyfile.web` out of the build context, so excluding it would break the build.

- [ ] **Step 5: Rebuild and verify Caddy accepts the config**

```bash
docker build -f apps/web/Dockerfile -t eduway-web:local .
MSYS_NO_PATHCONV=1 docker run --rm --entrypoint caddy eduway-web:local \
  validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

Expected: `Valid configuration`. `MSYS_NO_PATHCONV=1` is required in Git Bash on Windows, which otherwise rewrites `/etc/caddy/Caddyfile` into a Windows path.

- [ ] **Step 6: Update the smoke test's header comments**

The assertions in `deploy/smoke-test.sh` are still correct and must not change. Only the usage comment block at the top is stale. Replace lines 2-8 (from `# Qurilgan konteynerdagi...` through the `docker rm -f` line) with:

```bash
# Qurilgan web konteyneridagi Caddy statik serverini tekshiradi.
#
#   docker build -f apps/web/Dockerfile -t eduway-web:local .
#   docker run --rm -d -p 8080:80 --name eduway-smoke eduway-web:local
#   BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
#   docker rm -f eduway-smoke
```

- [ ] **Step 7: Run the smoke test against the running container**

```bash
docker run --rm -d -p 8080:80 --name eduway-smoke eduway-web:local
BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
docker rm -f eduway-smoke
```

Expected: `Barcha tekshiruvlar muvaffaqiyatli`. All six assertions pass — root returns 200 with `<div id="root">`, `/students` falls back to the same HTML, the hashed asset carries `max-age=31536000, immutable`, and both HTML responses carry `no-cache`.

The `/students` assertion holds regardless of the app's route table: Caddy's `try_files` returns `index.html` for any unmatched path.

- [ ] **Step 8: Commit**

```bash
git add apps/web/Dockerfile .dockerignore deploy/smoke-test.sh
git commit -m "Serve the web bundle from Caddy instead of exporting it

The final stage was FROM scratch, producing a bundle to copy onto the host.
Routing by network alias needs a real HTTP container, so give the image a
caddy:2-alpine runtime stage over the existing deploy/Caddyfile.web. Caddy
rather than nginx because the rest of the deployment is Caddy-fronted and
that config already handles the SPA fallback and the header/try_files
ordering trap.

Make .dockerignore monorepo-aware while here. It only ignored a root-level
dist, so a stale apps/web/dist in the working tree entered the build context.
deploy/ stays included — the runtime stage copies the Caddyfile from it."
```

---

### Task 3: Server deployment artifacts

The two compose files under `deploy/` still describe a Supabase-era web-only stack with no API and no database. This task writes the real stacks, the server's env contract, and the central Caddy block that routes to them.

**Files:**
- Rewrite: `deploy/docker-compose.prod.yml`
- Rewrite: `deploy/docker-compose.test.yml`
- Create: `deploy/.env.example`
- Rewrite: `deploy/caddy-site.example`
- Modify: `.env.example` (root — add the four variables `env.ts` requires but the example omits)

**Interfaces:**
- Consumes: the `api` image from Task 1 (needs `npm run migration:run:prod`) and the `web` image from Task 2 (serves HTTP on :80).
- Produces: compose stacks reading `${API_IMAGE}`, `${WEB_IMAGE}`, `${POSTGRES_PASSWORD}`, `${DB_APP_PASSWORD}`, `${DB_ADMIN_PASSWORD}` and `${COMPOSE_PROJECT_NAME}` from a sibling `.env`; stack filenames `docker-compose.prod.yml` / `docker-compose.test.yml` and aliases `eduway-{api,web}-{prod,test}`. Task 4 renders that `.env` and ships the files; Task 5 documents them.

- [ ] **Step 1: Confirm the current compose files describe the wrong system**

```bash
grep -c 'image:' deploy/docker-compose.prod.yml
grep -E 'api|postgres|db:' deploy/docker-compose.prod.yml || echo "NO API, NO DB"
```

Expected: one `image:` line and `NO API, NO DB`. The file describes a single `web` service against hosted Supabase.

- [ ] **Step 2: Write `deploy/docker-compose.prod.yml`**

```yaml
# eduway CRM — PROD stack.
# Bu fayl va yonidagi .env serverga CI tomonidan yuboriladi.
# Serverda QO'LDA tahrirlamang — har deployda ustidan yoziladi.
#
# Dizayn: docs/superpowers/specs/2026-08-31-monorepo-deploy-rework-design.md

# Uchala servis bir xil log cheklovini ulashadi. Top-level `x-` kaliti compose
# spetsifikatsiyasida rasman ruxsat etilgan va anchor'ni servis ichiga
# yashirishdan ko'ra o'qishga qulay.
x-logging: &logging
  driver: json-file
  options:
    max-size: '10m'
    max-file: '3'

services:
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
      POSTGRES_DB: crm
      # Deterministik collation: ORDER BY hamma mashinada bir xil bo'lsin.
      POSTGRES_INITDB_ARGS: '--encoding=UTF8 --locale=C'
    command: [postgres, -c, timezone=UTC]
    # Port ATAYLAB publish qilinmaydi. Hostda allaqachon boshqa Postgres bor,
    # va bu bazaga faqat api konteyneri `internal` tarmoq orqali kiradi.
    volumes:
      - pgdata:/var/lib/postgresql/data
    networks: [internal]
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U postgres -d crm']
      interval: 10s
      timeout: 5s
      retries: 12
    logging: *logging

  api:
    image: ${API_IMAGE:?set API_IMAGE}
    restart: unless-stopped
    # Sirlar: CI APP_* o'zgaruvchilaridan render qilgan .env.
    # DB_APP_PASSWORD va DB_ADMIN_PASSWORD ham shu yerdan keladi — Extensions
    # migration'i crm_app / crm_admin rollarini o'sha parollar bilan yaratadi.
    env_file: [.env]
    environment:
      NODE_ENV: production
      PORT: '3000'
      # CI o'zgaruvchisi EMAS: `env | grep ^APP_ | sed s/^APP_//` renderi
      # APP_TIMEZONE ni TIMEZONE ga aylantirib yuborardi.
      APP_TIMEZONE: Asia/Tashkent
      # Parol bitta joyda yashasin — URL'lar shu yerda yig'iladi.
      DATABASE_URL: postgres://crm_app:${DB_APP_PASSWORD:?set DB_APP_PASSWORD}@db:5432/crm
      DATABASE_ADMIN_URL: postgres://crm_admin:${DB_ADMIN_PASSWORD:?set DB_ADMIN_PASSWORD}@db:5432/crm
      DATABASE_MIGRATION_URL: postgres://postgres:${POSTGRES_PASSWORD}@db:5432/crm
    depends_on:
      db:
        condition: service_healthy
    networks:
      internal:
      caddy_net:
        aliases: [eduway-api-prod]
    logging: *logging

  web:
    image: ${WEB_IMAGE:?set WEB_IMAGE}
    restart: unless-stopped
    # `internal` ATAYLAB yo'q: web faqat statik fayl beradi, na DB, na API kerak.
    networks:
      caddy_net:
        aliases: [eduway-web-prod]
    logging: *logging

networks:
  internal:
  caddy_net:
    external: true

volumes:
  pgdata:
```

- [ ] **Step 3: Write `deploy/docker-compose.test.yml`**

Identical to the prod file with exactly three changes: the header says `TEST stack`, and the two aliases become `eduway-api-test` and `eduway-web-test`. Everything else — including the volume name `pgdata` and the service names — stays the same. Compose prefixes volumes and networks with `COMPOSE_PROJECT_NAME`, so `eduway-test_pgdata` and `eduway-prod_pgdata` are already distinct.

Copy the file and patch it, so the two cannot drift:

```bash
cp deploy/docker-compose.prod.yml deploy/docker-compose.test.yml
sed -i 's/^# eduway CRM — PROD stack\./# eduway CRM — TEST stack./' deploy/docker-compose.test.yml
sed -i 's/eduway-api-prod/eduway-api-test/' deploy/docker-compose.test.yml
sed -i 's/eduway-web-prod/eduway-web-test/' deploy/docker-compose.test.yml
grep -n 'TEST stack\|eduway-api-test\|eduway-web-test' deploy/docker-compose.test.yml
```

Expected: three matching lines, and no remaining `prod` alias.

- [ ] **Step 4: Create `deploy/.env.example`**

```
# Serverdagi runtime konfiguratsiya — deploy/docker-compose.{prod,test}.yml uchun.
#
# PRODUCTION'da bu fayl VPS'da CI deploy job'i tomonidan GitLab CI/CD
# o'zgaruvchilaridan RENDER qilinadi: APP_ prefiksi kesiladi, ya'ni
# APP_JWT_ACCESS_SECRET -> JWT_ACCESS_SECRET.
# Serverda QO'LDA TAHRIRLAMANG — har deployda ustidan yoziladi.
#
# Bu fayl repoda faqat kontrakt sifatida turadi. Lokal tekshirish uchun:
#   cp deploy/.env.example deploy/.env

# ── Deploy job qo'shadi ──
COMPOSE_PROJECT_NAME=eduway-prod
API_IMAGE=registry.gitlab.com/<group>/<project>/api:main-abc1234
WEB_IMAGE=registry.gitlab.com/<group>/<project>/web:main-abc1234

# ── Ma'lumotlar bazasi ──
# Compose DATABASE_URL / DATABASE_ADMIN_URL / DATABASE_MIGRATION_URL ni shu uch
# paroldan yig'adi — to'liq URL'lar CI o'zgaruvchisi sifatida saqlanmaydi.
POSTGRES_PASSWORD=change-me
DB_APP_PASSWORD=change-me
DB_ADMIN_PASSWORD=change-me

# ── Auth ──  openssl rand -base64 48
JWT_ACCESS_SECRET=change-me-to-at-least-32-characters-long
JWT_REFRESH_SECRET=change-me-to-at-least-32-characters-long
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=30d
COOKIE_DOMAIN=eduway.uz
# Prod'da MAJBURIY `true` — aks holda API umuman ishga tushmaydi
# (apps/api/src/config/env.ts:110).
COOKIE_SECURE=true

# ── Shifrlangan ustunlar uchun AES-256-GCM kaliti ──
# Aynan 64 hex belgi:  openssl rand -hex 32
ENCRYPTION_KEY=0000000000000000000000000000000000000000000000000000000000000000

# ── POST /auth/setup uchun bir martalik token (birinchi platform admin) ──
SETUP_TOKEN=change-me

# ── Cloudflare R2 ──
# Quyidagi BESHTASI all-or-none: yo hammasi to'ldiriladi, yo hech qaysisi.
# Yarim to'ldirilgan guruh API'ni ishga tushmasligiga olib keladi.
R2_ACCOUNT_ID=
R2_ENDPOINT=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
# Ixtiyoriy, all-or-none guruhiga KIRMAYDI.
R2_PUBLIC_BASE_URL=

# ── Cloudflare Images (avatarlar) ── all-or-none
CF_IMAGES_ACCOUNT_ID=
CF_IMAGES_API_TOKEN=
CF_IMAGES_ACCOUNT_HASH=

# ── Eskiz SMS ── all-or-none
ESKIZ_EMAIL=
ESKIZ_PASSWORD=
ESKIZ_SENDER=

# ── Telegram ── mustaqil ixtiyoriy qiymatlar, all-or-none EMAS.
# Bot tokeni odatda admin UI orqali kiritiladi va bazada shifrlangan saqlanadi.
TELEGRAM_BOT_TOKEN=
TELEGRAM_GROUP_CHAT_ID=
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_WEBHOOK_URL=

# APP_TIMEZONE bu yerda YO'Q — u compose'ning environment blokida turadi.
```

- [ ] **Step 5: Verify both stacks interpolate cleanly**

`env_file: [.env]` means compose needs a real `.env` beside the stack file; `--env-file` alone is not enough and `config` would fail with "env file not found".

```bash
cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.prod.yml config > /dev/null && echo "prod OK"
docker compose -f deploy/docker-compose.test.yml config > /dev/null && echo "test OK"
docker compose -f deploy/docker-compose.prod.yml config | grep -E 'aliases|DATABASE_URL' 
rm deploy/.env
```

Expected: both print OK; the prod aliases are `eduway-api-prod` / `eduway-web-prod`; `DATABASE_URL` renders as `postgres://crm_app:change-me@db:5432/crm`. `deploy/.env` is covered by `.gitignore`'s `.env` pattern, which has no slash and so matches at any depth.

- [ ] **Step 6: Verify the guards actually fire on a missing variable**

```bash
cp deploy/.env.example deploy/.env
sed -i '/^POSTGRES_PASSWORD=/d' deploy/.env
docker compose -f deploy/docker-compose.prod.yml config > /dev/null || echo "guard fired as expected"
rm deploy/.env
```

Expected: `guard fired as expected`, with compose reporting `set POSTGRES_PASSWORD`. A silently empty database password must not be deployable.

- [ ] **Step 7: Rewrite `deploy/caddy-site.example`**

```
# Serverdagi MARKAZIY Caddyfile'ga QO'LDA qo'shiladigan bloklar.
# Bu fayl repoda faqat hujjat sifatida turadi — hech qaysi Caddy uni o'qimaydi.
#
# 1. Domenlarni o'zingiznikiga almashtiring.
# 2. Bloklarni serverdagi markaziy Caddyfile'ga ko'chiring.
# 3. Har ikki domen uchun DNS A-yozuvi shu server IP'siga qaratilganini tekshiring
#    (Caddy hal bo'lmaydigan nom uchun sertifikat ololmaydi).
# 4. `caddy reload`.
#
# Markaziy Caddy konteyneri `caddy_net` tarmog'ida bo'lishi SHART, aks holda
# quyidagi nomlar hal bo'lmaydi.
#
# Path KESILMAYDI: API'ning o'zi `/api/...` kutadi (main.ts:32 —
# setGlobalPrefix('api')), shuning uchun handle_path yoki uri strip_prefix kerak emas.
#
# Websocket uchun alohida sozlama yo'q: reverse_proxy Upgrade sarlavhasini o'zi
# hal qiladi, ya'ni /socket.io/* shundoq ishlaydi.

eduway.uz {
	@api path /api/* /socket.io/*
	handle @api {
		# API javoblari siqilmagan holda keladi — NestJS'da compression yo'q.
		# Statik tomonda `encode` ATAYLAB yo'q: web konteyneridagi Caddy allaqachon
		# siqadi va handle bloklari o'zaro istisno, ya'ni ikki marta siqilmaydi.
		encode zstd gzip
		reverse_proxy eduway-api-prod:3000
	}

	handle {
		reverse_proxy eduway-web-prod:80
	}
}

test.eduway.uz {
	@api path /api/* /socket.io/*
	handle @api {
		encode zstd gzip
		reverse_proxy eduway-api-test:3000
	}

	handle {
		reverse_proxy eduway-web-test:80
	}
}
```

- [ ] **Step 8: Verify the Caddy block parses**

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd)/deploy:/w" -w /w caddy:2-alpine \
  caddy validate --adapter caddyfile --config caddy-site.example
```

Expected: `Valid configuration`. Caddy parses and provisions the config without starting servers or requesting certificates, so unresolvable upstream names and real domains are both fine here.

- [ ] **Step 9: Fix the root `.env.example` drift**

This file documents local development, but it disagrees with `apps/api/src/config/env.ts` in two ways that make a correctly-followed example fail validation.

In the R2 block, add `R2_ENDPOINT=` directly after `R2_ACCOUNT_ID=`, and replace the block's comment with one that states the grouping:

```
# ── Cloudflare R2 (general file storage) ──
# The first five are all-or-none; R2_PUBLIC_BASE_URL is independent.
R2_ACCOUNT_ID=
R2_ENDPOINT=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
R2_PUBLIC_BASE_URL=
```

In the Telegram block, replace the two existing lines with all four variables and a corrected comment — `env.ts` has no all-or-none refinement for Telegram, so the current "all-or-none" note is wrong:

```
# ── Telegram support chat ── independent optionals, NOT all-or-none.
# The bot token is normally entered through the admin UI and stored encrypted.
TELEGRAM_BOT_TOKEN=
TELEGRAM_GROUP_CHAT_ID=
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_WEBHOOK_URL=
```

- [ ] **Step 10: Verify the example now covers every variable the schema declares**

```bash
grep -oE '^\s{4}[A-Z][A-Z0-9_]+:' apps/api/src/config/env.ts | tr -d ' :' | sort -u > /tmp/schema.txt
grep -oE '^[A-Z][A-Z0-9_]+=' .env.example | tr -d '=' | sort -u > /tmp/example.txt
comm -23 /tmp/schema.txt /tmp/example.txt
```

Expected: no output apart from `DATABASE_LOGGING` (an opt-in debug flag that is deliberately undocumented). Every other schema variable now appears in the example.

- [ ] **Step 11: Commit**

```bash
git add deploy/docker-compose.prod.yml deploy/docker-compose.test.yml \
        deploy/.env.example deploy/caddy-site.example .env.example
git commit -m "Describe the real stack in the deploy compose files

Both compose files still described the Supabase-era system: a lone web
service, no API and no database. Write the actual three-service stack for
each environment, joined to the external caddy_net by alias so the central
Caddy can reach them without any published port — the host already runs
another Postgres, and two environments would otherwise need four host ports
tracked by hand.

Add deploy/.env.example as the server's env contract, and a central Caddy
block that routes /api and /socket.io to the API and everything else to the
static container.

Fix two disagreements between the root .env.example and config/env.ts while
here: R2_ENDPOINT was missing although the R2 all-or-none group requires it,
so R2 configured from the example could not boot, and the Telegram block was
labelled all-or-none when the schema applies no such refinement to it."
```

---

### Task 4: GitLab CI pipeline

The pipeline still installs with `npm ci` against a lockfile that no longer exists and spends two of its five stages deploying Supabase. This task replaces it.

**Files:**
- Rewrite: `.gitlab-ci.yml`

**Interfaces:**
- Consumes: `npm run migration:run:prod` (Task 1), the buildable `api` and `web` images (Tasks 1-2), the stack filenames and `.env` variable names (Task 3).
- Produces: the CI variable contract Task 5's runbook documents — `SSH_PRIVATE_KEY`, `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PORT`, `DEPLOY_PATH_PROD`, `DEPLOY_PATH_TEST`, plus the `APP_*` set.

- [ ] **Step 1: Confirm the current pipeline is unrunnable**

```bash
grep -n 'npm ci\|package-lock\|supabase' .gitlab-ci.yml | head -20
ls package-lock.json 2>&1
```

Expected: several `npm ci` / `supabase` hits, and `package-lock.json` does not exist. Every job in the current file would fail at `before_script`.

- [ ] **Step 2: Write the new `.gitlab-ci.yml`**

```yaml
# eduway CRM — CI/CD
#
# Muhitlar:  test -> `test` branch,  prod -> `main` branch
#
# Dizayn:   docs/superpowers/specs/2026-08-31-monorepo-deploy-rework-design.md
# Runbook:  deploy/README.md

stages: [build, images, migrate, deploy, rollout]

variables:
  # Tegda branch nomi saqlanadi: `test` `main` ga merge qilinganda SHA bir xil
  # bo'ladi, va rollback paytida qaysi branchdan chiqqani ko'rinib tursin.
  API_IMAGE: $CI_REGISTRY_IMAGE/api:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA
  WEB_IMAGE: $CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA

# ================= BUILD =================

build:
  stage: build
  # alpine EMAS: @node-rs/argon2 platformaga xos optional dependency orqali
  # keladi. Dockerfile'lar node:22-alpine da qoladi — u yerda musl build kerak;
  # bu job esa faqat build/lint/typecheck qiladi, ortiqcha xavf olishi shart emas.
  image: node:22-bookworm-slim
  before_script:
    - corepack enable
    - pnpm install --frozen-lockfile
  script:
    # 15 ta task. allow_failure YO'Q — bu haqiqiy sifat darvozasi.
    - pnpm turbo run build lint typecheck
  rules:
    - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
    - if: '$CI_COMMIT_BRANCH'

# ================= IMAGES =================

images:
  stage: images
  image: docker:27
  needs: [build]
  services:
    - docker:27-dind
  variables:
    DOCKER_BUILDKIT: '1'
    DOCKER_TLS_CERTDIR: '/certs'
  before_script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login -u "$CI_REGISTRY_USER" --password-stdin "$CI_REGISTRY"
  script:
    # Build-arg YO'Q. Web bundle'i muhitdan mustaqil: apps/web/src/api/http.ts
    # da BASE = '/api', va apps/web/src ichida import.meta.env ishlatilmaydi.
    - docker build -f apps/api/Dockerfile -t "$API_IMAGE" -t "$CI_REGISTRY_IMAGE/api:$CI_COMMIT_BRANCH" .
    - docker build -f apps/web/Dockerfile -t "$WEB_IMAGE" -t "$CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH" .
    - docker push "$API_IMAGE"
    - docker push "$CI_REGISTRY_IMAGE/api:$CI_COMMIT_BRANCH"
    - docker push "$WEB_IMAGE"
    - docker push "$CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH"
  rules:
    - if: '$CI_COMMIT_BRANCH == "main" || $CI_COMMIT_BRANCH == "test"'

# ================= YASHIRIN SHABLONLAR =================

.ssh:
  image: alpine:3.20
  before_script:
    - apk add --no-cache openssh-client
    - mkdir -p ~/.ssh && chmod 700 ~/.ssh
    - printf '%s\n' "$SSH_PRIVATE_KEY" > ~/.ssh/id_deploy && chmod 600 ~/.ssh/id_deploy
    - ssh-keyscan -p "${DEPLOY_PORT:-22}" "$DEPLOY_HOST" >> ~/.ssh/known_hosts
    - export SSHCMD="ssh -i $HOME/.ssh/id_deploy -p ${DEPLOY_PORT:-22} $DEPLOY_USER@$DEPLOY_HOST"
    - export SCPCMD="scp -i $HOME/.ssh/id_deploy -P ${DEPLOY_PORT:-22}"
    # caddy_net bo'lmasa konteyner proxy ortiga tushmaydi va deploy ma'nosiz.
    # Tarmoq topilmasa docker non-zero qaytaradi va job shu yerda yiqiladi.
    - $SSHCMD "docker network inspect caddy_net > /dev/null"
    - $SSHCMD "mkdir -p $DEPLOY_PATH"
    - $SCPCMD "deploy/$STACK_FILE" "$DEPLOY_USER@$DEPLOY_HOST:$DEPLOY_PATH/"

.migrate_base:
  extends: .ssh
  stage: migrate
  script:
    - env | grep '^APP_' | sed 's/^APP_//' > app.env
    - echo "COMPOSE_PROJECT_NAME=$COMPOSE_PROJECT_NAME" >> app.env
    - echo "API_IMAGE=$API_IMAGE" >> app.env
    - echo "WEB_IMAGE=$WEB_IMAGE" >> app.env
    - $SCPCMD app.env "$DEPLOY_USER@$DEPLOY_HOST:$DEPLOY_PATH/.env"
    - $SSHCMD "cd $DEPLOY_PATH && echo '$CI_REGISTRY_PASSWORD' | docker login -u '$CI_REGISTRY_USER' --password-stdin $CI_REGISTRY && docker compose -f $STACK_FILE pull db api && docker compose -f $STACK_FILE up -d db && docker compose -f $STACK_FILE run --rm api npm run migration:run:prod"

.deploy_base:
  extends: .ssh
  stage: deploy
  # `needs` EMAS, `dependencies`: `needs` stage tartibini chetlab o'tib
  # deploy'ni migrate'dan OLDIN ishga tushirishi mumkin edi. `dependencies`
  # faqat artefakt uzatishni belgilaydi va stage tartibi saqlanadi.
  dependencies: [images]
  script:
    - env | grep '^APP_' | sed 's/^APP_//' > app.env
    - echo "COMPOSE_PROJECT_NAME=$COMPOSE_PROJECT_NAME" >> app.env
    - echo "API_IMAGE=$API_IMAGE" >> app.env
    - echo "WEB_IMAGE=$WEB_IMAGE" >> app.env
    - $SCPCMD app.env "$DEPLOY_USER@$DEPLOY_HOST:$DEPLOY_PATH/.env"
    - $SSHCMD "cd $DEPLOY_PATH && echo '$CI_REGISTRY_PASSWORD' | docker login -u '$CI_REGISTRY_USER' --password-stdin $CI_REGISTRY && docker compose -f $STACK_FILE pull && docker compose -f $STACK_FILE up -d"
    # Dangling-only, bir haftalik. `-a` ISHLATMANG: bu host boshqa loyihalarni
    # ham xizmat qiladi va `-a` ularning rollback image'larini o'chirib yuborardi.
    - $SSHCMD "docker image prune -f --filter until=168h"

.rollout_base:
  extends: .ssh
  stage: rollout
  script:
    - env | grep '^APP_' | sed 's/^APP_//' > app.env
    - echo "COMPOSE_PROJECT_NAME=$COMPOSE_PROJECT_NAME" >> app.env
    # Serverda HOZIR ishlayotgan image pinlari saqlanadi: rollout kodni emas,
    # faqat sirlarni yangilaydi.
    - $SSHCMD "grep -E '^(API_IMAGE|WEB_IMAGE)=' $DEPLOY_PATH/.env" >> app.env
    - $SCPCMD app.env "$DEPLOY_USER@$DEPLOY_HOST:$DEPLOY_PATH/.env"
    - $SSHCMD "cd $DEPLOY_PATH && docker compose -f $STACK_FILE up -d"

# ================= PROD (main) =================

migrate:prod:
  extends: .migrate_base
  environment:
    name: production
  resource_group: production
  variables:
    STACK_FILE: docker-compose.prod.yml
    COMPOSE_PROJECT_NAME: eduway-prod
    DEPLOY_PATH: $DEPLOY_PATH_PROD
  rules:
    # Migration fayli o'zgarganda AVTOMATIK va bloklovchi: migration yiqilsa
    # yangi kod eski sxema ustiga chiqmasligi kerak.
    - if: '$CI_COMMIT_BRANCH == "main"'
      changes: [apps/api/src/database/migrations/**/*]
      when: on_success
    # Aks holda qo'lda bosiladigan tugma. allow_failure SHART, aks holda
    # bosilmagan manual job pipeline'ni bloklab qo'yadi.
    - if: '$CI_COMMIT_BRANCH == "main"'
      when: manual
      allow_failure: true

deploy:prod:
  extends: .deploy_base
  environment:
    name: production
  resource_group: production
  variables:
    STACK_FILE: docker-compose.prod.yml
    COMPOSE_PROJECT_NAME: eduway-prod
    DEPLOY_PATH: $DEPLOY_PATH_PROD
  rules:
    - if: '$CI_COMMIT_BRANCH == "main"'

rollout:prod:
  extends: .rollout_base
  environment:
    name: production
  resource_group: production
  variables:
    STACK_FILE: docker-compose.prod.yml
    COMPOSE_PROJECT_NAME: eduway-prod
    DEPLOY_PATH: $DEPLOY_PATH_PROD
  rules:
    - if: '$CI_COMMIT_BRANCH == "main"'
      when: manual
      allow_failure: true

# ================= TEST (test) =================

migrate:test:
  extends: .migrate_base
  environment:
    name: testing
  resource_group: testing
  variables:
    STACK_FILE: docker-compose.test.yml
    COMPOSE_PROJECT_NAME: eduway-test
    DEPLOY_PATH: $DEPLOY_PATH_TEST
  rules:
    - if: '$CI_COMMIT_BRANCH == "test"'
      changes: [apps/api/src/database/migrations/**/*]
      when: on_success
    - if: '$CI_COMMIT_BRANCH == "test"'
      when: manual
      allow_failure: true

deploy:test:
  extends: .deploy_base
  environment:
    name: testing
  resource_group: testing
  variables:
    STACK_FILE: docker-compose.test.yml
    COMPOSE_PROJECT_NAME: eduway-test
    DEPLOY_PATH: $DEPLOY_PATH_TEST
  rules:
    - if: '$CI_COMMIT_BRANCH == "test"'

rollout:test:
  extends: .rollout_base
  environment:
    name: testing
  resource_group: testing
  variables:
    STACK_FILE: docker-compose.test.yml
    COMPOSE_PROJECT_NAME: eduway-test
    DEPLOY_PATH: $DEPLOY_PATH_TEST
  rules:
    - if: '$CI_COMMIT_BRANCH == "test"'
      when: manual
      allow_failure: true
```

Note `STACK_FILE`, not `COMPOSE_FILE`: `COMPOSE_FILE` is a variable Docker Compose reads from the environment, and reusing the name invites confusion in any job that also runs compose locally.

- [ ] **Step 3: Verify the YAML parses and the job set is exactly right**

```bash
python -c "import yaml; d=yaml.safe_load(open('.gitlab-ci.yml')); print('\n'.join(sorted(k for k in d if not k.startswith('.') and k not in ('stages','variables'))))"
```

Expected exactly these eight jobs — `build`, `images`, and three per-environment pairs:

```
build
deploy:prod
deploy:test
images
migrate:prod
migrate:test
rollout:prod
rollout:test
```

A ninth entry named `seed` anything would violate the Global Constraints. If `python` is unavailable, `node -e "console.log(Object.keys(require('js-yaml').load(require('fs').readFileSync('.gitlab-ci.yml','utf8'))).filter(k=>!k.startsWith('.')).sort().join('\n'))"` gives the same answer.

- [ ] **Step 4: Verify no Supabase or npm remnants survive**

```bash
grep -nE 'supabase|npm ci|package-lock|VITE_|allow_failure: true' .gitlab-ci.yml
```

Expected: only the four `allow_failure: true` lines belonging to the manual `migrate:*` and `rollout:*` jobs. No `supabase`, `npm ci`, `package-lock`, or `VITE_` hits at all.

- [ ] **Step 5: Verify the prune command is the safe form**

```bash
grep -n 'image prune' .gitlab-ci.yml
```

Expected: exactly one line, reading `docker image prune -f --filter until=168h`. If it contains `-a`, it is wrong — see Global Constraints.

- [ ] **Step 6: Validate against GitLab's CI linter**

If `glab` is available and the project is linked:

```bash
glab ci lint .gitlab-ci.yml
```

Expected: `✓ CI/CD YAML is valid`. If `glab` is not installed, skip this step and note it — GitLab also lints the file automatically on the first push, and Steps 3-5 already cover structure.

- [ ] **Step 7: Commit**

```bash
git add .gitlab-ci.yml
git commit -m "Rewrite the pipeline for the monorepo

Every job still ran npm ci against a package-lock.json that no longer
exists, and two of the five stages deployed a Supabase project that has been
removed, so the pipeline could not complete a single job.

Replace it with build -> images -> migrate -> deploy -> rollout over DRY base
templates, one pair of jobs per environment. Migrations get their own stage
ahead of deploy, automatic when a migration file changes and manual
otherwise, so a failed migration cannot let new code reach an old schema.

Two deliberate departures from the ielts-mock reference: image pruning is
dangling-only and time-filtered, because this host serves other projects
whose rollback images an unfiltered prune -a would delete, and there is no
seed stage, because this seed writes fixed demo credentials and has no
production guard."
```

---

### Task 5: Retire the superseded artifacts and rewrite the runbook

With the new path working, remove the old one. Deletions come last on purpose: until this point the repo always had some deploy story that worked.

**Files:**
- Delete: `Dockerfile` (repo root)
- Delete: `docker-compose.prod.yml` (repo root)
- Delete: `supabase/config.toml` (already removed from the working tree; commit the deletion)
- Rewrite: `deploy/README.md`
- Modify: `.gitignore` (drop the `web-dist` entry)
- Modify: `CLAUDE.md` (Deployment section)

**Interfaces:**
- Consumes: everything from Tasks 1-4 — the runbook documents the scripts, stack files, aliases and CI variables those tasks produced.
- Produces: nothing later depends on this.

- [ ] **Step 1: Confirm exactly which files are going, and which must stay**

```bash
head -3 Dockerfile
head -3 docker-compose.prod.yml
head -3 docker-compose.yml
```

Expected: `Dockerfile` is the Supabase Vite build; `docker-compose.prod.yml` is the server-side-build prod stack. `docker-compose.yml` is the **local dev database** used by `pnpm db:up` — it must **not** be deleted.

- [ ] **Step 2: Delete the three superseded files**

```bash
git rm Dockerfile docker-compose.prod.yml
git rm --cached supabase/config.toml
rmdir supabase 2>/dev/null || true
```

- [ ] **Step 3: Verify no Supabase references remain outside the historical spec**

```bash
git grep -il supabase -- . ':!docs/superpowers/specs' || echo "clean"
```

Expected: `clean`. The 2026-08-17 spec keeps its Supabase references — it is a historical record and is correctly retained.

- [ ] **Step 4: Verify the dev database still works**

```bash
pnpm db:up
pnpm db:psql -c "select 1"
```

Expected: the container starts and the query returns. This proves the correct compose file survived.

- [ ] **Step 5: Drop the stale `web-dist` ignore**

In `.gitignore`, remove these two lines — the export stage they referred to no longer exists:

```
# Static bundle exported from the web image on the deploy host.
web-dist
```

- [ ] **Step 6: Rewrite the Deployment section of `CLAUDE.md`**

Replace the section from `## Deployment` through the `docker compose -f docker-compose.prod.yml up -d --build` fenced block with:

```markdown
## Deployment

`eduway.uz`, on a shared host that also serves other projects — **do not touch them**.
Caddy (not nginx) fronts everything. The central Caddyfile gets one site block per
environment and reaches containers by **network alias** over the external `caddy_net`
network; nothing publishes a host port, so there is no port bookkeeping to collide
with the other projects.

Two stacks run side by side, separated by `COMPOSE_PROJECT_NAME` and deploy path:
`main` → `eduway-prod`, `test` → `eduway-test`. GitLab CI builds both images, pushes
them to the registry, and deploys over SSH. **The server's `.env` is rendered from
`APP_*` CI variables on every deploy — never hand-edit it.** Migrations run as their
own stage before deploy, from compiled output inside the API image
(`npm run migration:run:prod`).

Full runbook, including the CI variable list and first-time setup: `deploy/README.md`.
```

Keep the "Terminology" paragraph that follows it exactly as it is.

- [ ] **Step 7: Rewrite `deploy/README.md`**

```markdown
# eduway CRM — Deploy Runbook

pnpm monorepo: NestJS API (`apps/api`) + React SPA (`apps/web`) + o'z Postgres'i.
Dizayn: `docs/superpowers/specs/2026-08-31-monorepo-deploy-rework-design.md`.

| Muhit | Branch | Compose project | Stack fayli | Alias'lar |
|---|---|---|---|---|
| test | `test` | `eduway-test` | `docker-compose.test.yml` | `eduway-api-test`, `eduway-web-test` |
| prod | `main` | `eduway-prod` | `docker-compose.prod.yml` | `eduway-api-prod`, `eduway-web-prod` |

Pipeline: `build → images → migrate → deploy → rollout`.

## Odatiy release

`test` branchga push → `build` → `images` → (`migrate:test`) → `deploy:test`.
Tekshirib bo'lgach `main` ga merge qiling — xuddi shu oqim prod uchun.

`apps/api/src/database/migrations/**` o'zgargan bo'lsa `migrate:*` avtomatik va
bloklovchi ishlaydi: u yiqilsa `deploy` umuman ishga tushmaydi. O'zgarish bo'lmasa
qo'lda bosiladigan tugma sifatida turadi.

## Arxitektura

```
Internet ──► markaziy Caddy (80/443, TLS, caddy_net)
   ├─ eduway.uz        /api/*, /socket.io/* ──► eduway-api-prod:3000
   │                   qolgan hammasi       ──► eduway-web-prod:80
   └─ test.eduway.uz   /api/*, /socket.io/* ──► eduway-api-test:3000
                       qolgan hammasi       ──► eduway-web-test:80

Stack ichida: internal tarmoq ──► db  (port publish QILINMAYDI)
```

Hech bir servis host portini egallamaydi. Bu ataylab: host boshqa loyihalarni ham
xizmat qiladi va unda allaqachon boshqa Postgres 5432 da turadi.

## Birinchi marta o'rnatish

1. **Server.** Docker va compose o'rnatilgan; deploy foydalanuvchisi `docker`
   guruhida; `caddy_net` mavjud:
   ```bash
   docker network inspect caddy_net > /dev/null && echo mavjud
   docker ps --filter name=caddy --format '{{.Names}}\t{{.Networks}}'
   ```
   Markaziy Caddy konteyneri ham `caddy_net` da bo'lishi SHART.
2. **DNS.** Ikkala domen uchun A-yozuvi shu server IP'siga qaratilsin. Cloudflare
   ishlatilsa: yo DNS-only (kulrang bulut), yoki proxied + SSL rejimi **Full (strict)**.
3. **Markaziy Caddy.** `deploy/caddy-site.example` bloklarini serverdagi markaziy
   Caddyfile'ga ko'chiring, domenlarni almashtiring, `caddy reload`.
4. **GitLab.** Pastdagi o'zgaruvchilarni kiriting va `main` bilan `test` ni
   **protected branch** qiling — aks holda protected o'zgaruvchilar joblarga
   ko'rinmaydi.
5. **Birinchi deploy.** `test` ga push qiling. `migrate:test` yangi bazada uchala
   migration'ni qo'llaydi va `crm_app` / `crm_admin` rollarini yaratadi.
6. **Birinchi platform admin.** `SETUP_TOKEN` bilan `POST /auth/setup`.
7. Tekshirib bo'lgach `main` ga merge qiling.

## GitLab CI/CD Variables

Settings → CI/CD → Variables.

### CI-ichki

| O'zgaruvchi | Namuna | Masked | Protected |
|---|---|---|---|
| `SSH_PRIVATE_KEY` | deploy kalitining to'liq mazmuni | ha | ha |
| `DEPLOY_HOST` | `203.0.113.10` | yo'q | ha |
| `DEPLOY_USER` | `deploy` | yo'q | ha |
| `DEPLOY_PORT` | `22` (ixtiyoriy, default 22) | yo'q | ha |
| `DEPLOY_PATH_PROD` | `/opt/eduway-prod` | yo'q | ha |
| `DEPLOY_PATH_TEST` | `/opt/eduway-test` | yo'q | ha |

`DEPLOY_PATH_TEST` va `DEPLOY_PATH_PROD` **boshqa-boshqa papka** bo'lishi shart —
bir xil bo'lsa ikkala stack bir-birining `.env` faylini ustidan yozadi.

SSH host kaliti deploy paytida `ssh-keyscan` bilan olinadi.

### `APP_*` → serverdagi `.env`

Deploy job `env | grep '^APP_' | sed 's/^APP_//'` bilan render qiladi, ya'ni
`APP_JWT_ACCESS_SECRET` serverga `JWT_ACCESS_SECRET` bo'lib tushadi.
To'liq ro'yxat va izohlar: `deploy/.env.example`.

**Har birini environment bo'yicha scope qiling** (`production` / `testing`) — shu
tarzda bitta nom ikki muhitda turli qiymatga ega bo'ladi.

Majburiylari: `APP_POSTGRES_PASSWORD`, `APP_DB_APP_PASSWORD`,
`APP_DB_ADMIN_PASSWORD`, `APP_JWT_ACCESS_SECRET`, `APP_JWT_REFRESH_SECRET`,
`APP_ENCRYPTION_KEY` (aynan 64 hex), `APP_COOKIE_SECURE=true`.

`APP_COOKIE_SECURE` `true` bo'lmasa API prod'da umuman ishga tushmaydi
(`apps/api/src/config/env.ts:110`).

`APP_TIMEZONE` **kiritilmaydi** — u compose'ning `environment` blokida turadi.
`sed 's/^APP_//'` uni `TIMEZONE` ga aylantirib yuborardi.

R2, Cloudflare Images va Eskiz guruhlari **all-or-none**: yarim to'ldirilgan guruh
API'ni ishga tushmasligiga olib keladi. Guruhni butunlay bo'sh qoldirish — to'g'ri.

## Sirni almashtirish (kodni qayta deploy qilmasdan)

GitLab'da `APP_*` qiymatini yangilang, so'ng `rollout:prod` (yoki `rollout:test`)
job'ini qo'lda bosing. U `.env` ni qaytadan render qiladi, lekin serverda hozir
ishlayotgan `API_IMAGE` / `WEB_IMAGE` pinlarini saqlab qoladi.

## Rollback

```bash
cd /opt/eduway-prod
grep -E '^(API_IMAGE|WEB_IMAGE)=' .env      # joriy pinlar
# GitLab → Deploy → Container Registry dan oldingi tegni oling
sed -i 's|^API_IMAGE=.*|API_IMAGE=<registry>/api:main-<eski-sha>|' .env
sed -i 's|^WEB_IMAGE=.*|WEB_IMAGE=<registry>/web:main-<eski-sha>|' .env
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

**Migration'lar avtomatik qaytmaydi.** Sxemani buzuvchi migration'dan keyin
rollback qilinsa, eski kod yangi sxemaga tushadi. Kerak bo'lsa qo'lda:

```bash
docker compose -f docker-compose.prod.yml run --rm api npm run migration:revert:prod
```

Muqobil: eski yashil pipeline'ning `deploy:prod` job'ini qayta ishga tushirish.

## Serverdagi `.env`

**Qo'lda tahrirlamang.** U har `deploy` va har `rollout` da CI tomonidan ustidan
yoziladi. O'zgartirish kerak bo'lsa GitLab o'zgaruvchisini yangilab, `rollout` ni
bosing.

## Yangi domen

Domenlar repoda saqlanmaydi — ular markaziy Caddyfile'ning bir qismi. DNS
A-yozuvini serverga qarating, markaziy Caddyfile'dagi blokni tahrirlang,
`caddy reload`. CI o'zgarishi shart emas.

## Yangi serverga ko'chish

1. Yangi serverda Docker, `caddy_net` va markaziy Caddy'ni tayyorlang.
2. DNS A-yozuvlarini yangi IP'ga qarating.
3. `DEPLOY_HOST`, `DEPLOY_PORT`, `SSH_PRIVATE_KEY`, `DEPLOY_USER`,
   `DEPLOY_PATH_TEST`, `DEPLOY_PATH_PROD` ni yangilang.
4. Bazani ko'chiring (`pg_dump` / `pg_restore`) — yangi stack bo'sh volume bilan
   ko'tariladi.
5. `test` ga push qiling, so'ng `main`.

## Lokal tekshirish

```bash
pnpm turbo run build lint typecheck        # 15 ta task

docker build -f apps/api/Dockerfile -t eduway-api:local .
docker build -f apps/web/Dockerfile -t eduway-web:local .

# Konteyner ichidagi Caddy konfigi (Git Bash'da MSYS_NO_PATHCONV=1 shart)
MSYS_NO_PATHCONV=1 docker run --rm --entrypoint caddy eduway-web:local \
  validate --config /etc/caddy/Caddyfile --adapter caddyfile

docker run --rm -d -p 8080:80 --name eduway-smoke eduway-web:local
BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
docker rm -f eduway-smoke

# Compose interpolyatsiyasi. `env_file: [.env]` sababli fayl yonida HAQIQIY
# .env bo'lishi shart — `--env-file .env.example` yolg'iz kifoya qilmaydi.
cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.prod.yml config
docker compose -f deploy/docker-compose.test.yml config
rm deploy/.env
```
```

- [ ] **Step 8: Verify the runbook has no stale references**

```bash
grep -inE 'supabase|feruz-web|npm ci|package-lock|edge function' deploy/README.md || echo "clean"
grep -c 'eduway' deploy/README.md
```

Expected: `clean`, then a count of at least 15. No `feruz-web-prod` aliases, no Supabase, no `npm ci`.

- [ ] **Step 9: Run the full quality gate one final time**

```bash
pnpm install
pnpm turbo run build lint typecheck
```

Expected: all 15 tasks pass. None of this task's changes touch application code, so a failure here means something earlier regressed.

- [ ] **Step 10: Commit**

```bash
git add -A Dockerfile docker-compose.prod.yml supabase deploy/README.md .gitignore CLAUDE.md
git commit -m "Retire the Supabase-era deploy path and rewrite the runbook

The repo carried two contradictory deploy stories. With the CI path working,
delete the older one: the root Dockerfile built a Supabase SPA with npm ci
against a lockfile that no longer exists, and the root docker-compose.prod.yml
built images on the server with no registry and no test environment. The
root docker-compose.yml stays — pnpm db:up depends on it.

Rewrite deploy/README.md, which still opened by calling the app a pure
frontend SPA against hosted Supabase and documented fifteen Supabase CI
variables. It now covers the APP_* rendering, the rollout job for rotating a
secret without redeploying code, and the fact that migrations do not roll
back with an image pin.

Drop the web-dist ignore, whose export stage no longer exists."
```

---

## Self-Review

**Spec coverage** — each spec section maps to a task:

| Spec section | Task |
|---|---|
| §2d.1, §2d.2, §7 — prod migration runner | Task 1 |
| §10 — web runtime stage | Task 2 |
| §6 — `.dockerignore` | Task 2 |
| §9 — compose stacks | Task 3 |
| §8, §13 — env contract | Task 3 (`deploy/.env.example`), Task 5 (runbook table) |
| §11 — central Caddy block | Task 3 |
| §2d.3 — root `.env.example` drift | Task 3 |
| §12 — pipeline | Task 4 |
| §5.1 — filtered prune | Task 4, verified in Step 5 |
| §5.3 — no seed stage | Task 4, verified by the job list in Step 3 |
| §5.4 — `APP_TIMEZONE` in compose | Task 3 compose, Task 5 runbook |
| §5.5 — no web build args | Task 2, Task 4 |
| §6 — deletions | Task 5 |
| §14 — rollback | Task 5 runbook |
| §15 — verification | distributed across every task |

No spec requirement is unassigned.

**Naming consistency, checked across tasks:** `eduway-api-prod` / `eduway-web-prod` / `eduway-api-test` / `eduway-web-test` are identical in Task 3's compose files, Task 3's Caddy block, and Task 5's runbook table. `STACK_FILE` (not `COMPOSE_FILE`) is used consistently throughout Task 4. `migration:run:prod` and `migration:revert:prod` are defined in Task 1 and consumed unchanged by Task 4's `.migrate_base` and Task 5's runbook. `API_IMAGE` / `WEB_IMAGE` are consistent across Tasks 3, 4 and 5.

**Ordering:** deletions are last, so a working deploy path exists at every commit.
