# GitLab CI/CD + Caddy deploy — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `feruz` CRM SPA'sini GitLab CI/CD orqali ikkita muhitga (test / prod) avtomatik deploy qilish; statik fayl serveri va reverse proxy sifatida Caddy.

**Architecture:** Ikki bosqichli Docker image (Node builder → `caddy:2-alpine` runtime) GitLab Container Registry orqali bitta VPS'ga yetkaziladi. Serverda ikkita mustaqil compose stack turadi va ular allaqachon mavjud tashqi `caddy_net` tarmog'iga barqaror network alias bilan ulanadi; TLS'ni shu tarmoqdagi markaziy Caddy tugatadi. Supabase migration va edge function'lari alohida CI joblari orqali deploy qilinadi.

**Tech Stack:** Vite 5, React 18, TypeScript 5, npm, Docker + BuildKit, `caddy:2-alpine`, docker compose, GitLab CI/CD, Supabase CLI v2.

**Spec:** [`docs/superpowers/specs/2026-08-17-gitlab-ci-caddy-deploy-design.md`](../specs/2026-08-17-gitlab-ci-caddy-deploy-design.md)

## Global Constraints

Bular butun reja bo'ylab amal qiladi; har bir taskning talablari shularni o'z ichiga oladi.

- **Ilova kodiga tegilmaydi.** `src/`, `supabase/migrations/`, `supabase/functions/` o'zgarmaydi. Faqat yangi infratuzilma fayllari qo'shiladi va `supabase/config.toml` yaratiladi.
- **Branchlar:** `main` → prod, `test` → test. Boshqa branch nomlari deploy qilmaydi.
- **Image teglari:** `$CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA` va ko'chuvchi `$CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH`. Branch nomi tegdan **hech qachon** olib tashlanmaydi — aks holda `test` `main` ga merge qilinganda bir xil SHA ostida turli Supabase project'li image'lar bir-birini ustidan yozadi.
- **Network alias'lar:** prod → `feruz-web-prod`, test → `feruz-web-test`. Markaziy Caddy shu nomlarga murojaat qiladi, shuning uchun ular barqaror interfeys.
- **Compose project nomlari:** prod → `feruz-prod`, test → `feruz-test`.
- **Tashqi tarmoq nomi:** `caddy_net` (serverda allaqachon mavjud, CI uni yaratmaydi).
- **Caddy runtime image:** `caddy:2-alpine`. **nginx ishlatilmaydi.**
- **Node image CI da:** `node:20-bookworm-slim` (alpine emas — Supabase CLI ikkilik fayli glibc talab qiladi).
- **Supabase CLI:** `npx --yes supabase@2` (major versiya pin qilingan).
- **YAML da shell guard'lari** har doim `- |` blok skalyari ichida yoziladi, bir qatorli `{ …; exit 1; }` idiomi emas — apostrof va ikki nuqta YAML parser'ini buzadi.
- **`quality` job'i `allow_failure: true`** — mavjud kodda 12 TS + 31 eslint xatosi bor va ularni tuzatish bu ish doirasiga kirmaydi.

## Oldindan talab qilinadigan narsalar

Ish boshlashdan oldin lokal muhitda quyidagilar tekshirilgan bo'lsin:

- **Docker demoni ishlab turishi** — Task 1 dagi `docker build` / `docker run`
  uchun shart. Tekshirish: `docker info --format '{{.ServerVersion}}'` versiya
  qaytarsin. Windows'da Docker Desktop'ni ishga tushiring; `pipe/dockerDesktopLinuxEngine`
  xatosi demon o'chiq ekanini bildiradi.
  (Task 2 dagi `docker compose config` demonsiz ham ishlaydi.)
- **Bash** — barcha tekshiruv buyruqlari Git Bash uchun yozilgan, PowerShell uchun emas.
- **Tarmoq** — `npx --yes js-yaml@4` va Docker base image'lari yuklab olinadi.

2026-08-17 holatiga ko'ra tasdiqlangan: `npm run build` o'tadi;
`npx --yes js-yaml@4 <fayl>` JSON qaytaradi; `docker compose config` demonsiz ishlaydi.

---

## Fayl tuzilishi

| Fayl | Mas'uliyati |
|---|---|
| `Dockerfile` | Bundle qurish va Caddy runtime image yig'ish |
| `.dockerignore` | Build kontekstini kichraytirish, sirlarni kontekstga tushirmaslik |
| `deploy/Caddyfile.web` | Konteyner **ichidagi** statik server: SPA fallback + kesh sarlavhalari |
| `deploy/smoke-test.sh` | Qurilgan konteyner to'g'ri ishlayotganini tekshiruvchi skript |
| `deploy/docker-compose.prod.yml` | Prod stack ta'rifi |
| `deploy/docker-compose.test.yml` | Test stack ta'rifi (faqat alias bilan farq qiladi) |
| `deploy/caddy-site.example` | Markaziy Caddyfile'ga qo'lda ko'chiriladigan namuna blok (hujjat) |
| `deploy/README.md` | Runbook: release, birinchi o'rnatish, rollback, migration, o'zgaruvchilar |
| `supabase/config.toml` | Har bir edge function uchun `verify_jwt` sozlamasi |
| `.gitlab-ci.yml` | Butun pipeline |

Taskları shu tuzilishga qarab bo'lingan: har bir task o'zi mustaqil tekshiriladigan natija beradi.

---

### Task 1: Docker image — Caddy statik server

Bu taskning natijasi: lokal mashinada qurilib, ishga tushirilib, tekshirib ko'rish mumkin bo'lgan ishlaydigan image.

**Files:**
- Create: `deploy/smoke-test.sh`
- Create: `.dockerignore`
- Create: `deploy/Caddyfile.web`
- Create: `Dockerfile`

**Interfaces:**
- Consumes: hech narsa (birinchi task).
- Produces: `feruz-web:local` nomli lokal image; `deploy/Caddyfile.web` fayli `Dockerfile` tomonidan `/etc/caddy/Caddyfile` ga ko'chiriladi; `deploy/smoke-test.sh` skripti `BASE_URL` muhit o'zgaruvchisini qabul qiladi (default `http://localhost:8080`) va muvaffaqiyatda 0, aks holda 1 qaytaradi.

- [ ] **Step 1: Tekshiruv skriptini yozish (failing test)**

Create `deploy/smoke-test.sh`:

```bash
#!/usr/bin/env bash
# Qurilgan konteynerdagi Caddy statik serverini tekshiradi.
#
#   docker build --build-arg VITE_SUPABASE_URL=https://example.supabase.co \
#                --build-arg VITE_SUPABASE_ANON_KEY=dummy -t feruz-web:local .
#   docker run --rm -d -p 8080:80 --name feruz-smoke feruz-web:local
#   BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
#   docker rm -f feruz-smoke

set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
fails=0

ok()  { printf 'ok   - %s\n' "$1"; }
bad() { printf 'FAIL - %s\n' "$1"; fails=$((fails + 1)); }

expect_status() {
  local path="$1" want="$2" got
  got=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$path")
  if [ "$got" = "$want" ]; then
    ok "$path -> $want"
  else
    bad "$path -> $got (kutilgan $want)"
  fi
}

expect_body() {
  local path="$1" needle="$2"
  if curl -s "$BASE_URL$path" | grep -q -- "$needle"; then
    ok "$path javobida '$needle' bor"
  else
    bad "$path javobida '$needle' topilmadi"
  fi
}

expect_header() {
  local path="$1" needle="$2"
  if curl -sI "$BASE_URL$path" | tr -d '\r' | grep -qi -- "$needle"; then
    ok "$path sarlavhasi: $needle"
  else
    bad "$path sarlavhasida '$needle' topilmadi"
  fi
}

# 1) Ildiz sahifa yuklanadi
expect_status / 200
expect_body / '<div id="root">'

# 2) SPA fallback: client-side route ham index.html qaytaradi
expect_status /students 200
expect_body /students '<div id="root">'

# 3) Hashli asset uzoq muddat keshlanadi
asset=$(curl -s "$BASE_URL/" | grep -o '/assets/[A-Za-z0-9._-]*\.js' | head -1)
if [ -z "$asset" ]; then
  bad "index.html ichida /assets/*.js havolasi topilmadi"
else
  expect_header "$asset" 'cache-control: public, max-age=31536000, immutable'
fi

# 4) HTML keshlanmaydi — eski bundle brauzerda qolib ketmasligi uchun
expect_header / 'cache-control: no-cache'
expect_header /students 'cache-control: no-cache'

printf '\n'
if [ "$fails" -gt 0 ]; then
  printf '%s ta tekshiruv yiqildi\n' "$fails"
  exit 1
fi
printf 'Barcha tekshiruvlar muvaffaqiyatli\n'
exit 0
```

- [ ] **Step 2: Skriptni ishga tushirib, yiqilishini ko'rish**

Run:

```bash
bash deploy/smoke-test.sh
```

Expected: FAIL — 8080 portda hech narsa tinglamayapti, barcha tekshiruvlar yiqiladi, exit code 1.

- [ ] **Step 3: `.dockerignore` yozish**

Create `.dockerignore`:

```
node_modules
dist
.git
.gitignore
.bolt
.claude
docs
*.log
.env
.env.*
```

`deploy/` **ataylab chiqarilmagan** — `Dockerfile` runtime bosqichida `deploy/Caddyfile.web` ni build kontekstidan ko'chiradi.

- [ ] **Step 4: `deploy/Caddyfile.web` yozish**

Create `deploy/Caddyfile.web`:

```
# Konteyner ICHIDAGI statik server.
# TLS'ni serverdagi markaziy Caddy tugatadi, shuning uchun bu yerda HTTPS yo'q.
{
	auto_https off
	admin off
}

:80 {
	root * /srv
	encode zstd gzip

	# Hashli assetlar — nomi o'zgargani uchun abadiy keshlash xavfsiz
	@assets path /assets/*
	header @assets Cache-Control "public, max-age=31536000, immutable"

	# Qolgan hamma narsa (HTML) keshlanmaydi.
	# DIQQAT: Caddy'da `header` `try_files` dan OLDIN ishlaydi, ya'ni matcher asl
	# so'rov yo'liga qaraydi. Shu sabab `header /index.html ...` deb yozib bo'lmaydi —
	# `/` va `/students` so'rovlari index.html qaytarsa ham, yo'li `/index.html` emas.
	@notAssets not path /assets/*
	header @notAssets Cache-Control "no-cache"

	# SPA fallback: mavjud bo'lmagan yo'l index.html ga tushadi
	try_files {path} /index.html
	file_server
}
```

- [ ] **Step 5: `Dockerfile` yozish**

Create `Dockerfile`:

```dockerfile
# syntax=docker/dockerfile:1

# ---- Builder: Vite bundle ----
FROM node:20-bookworm-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite VITE_* qiymatlarini build vaqtida bundle ICHIGA bake qiladi.
# Shu sababli test va prod uchun alohida image kerak.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY

RUN npm run build

# ---- Runtime: Caddy statik server (nginx EMAS) ----
FROM caddy:2-alpine AS runtime
COPY deploy/Caddyfile.web /etc/caddy/Caddyfile
COPY --from=builder /app/dist /srv
EXPOSE 80
```

- [ ] **Step 6: Image qurish**

Run:

```bash
docker build \
  --build-arg VITE_SUPABASE_URL=https://example.supabase.co \
  --build-arg VITE_SUPABASE_ANON_KEY=dummy-anon-key \
  -t feruz-web:local .
```

Expected: muvaffaqiyatli tugaydi, oxirgi qatorda `naming to docker.io/library/feruz-web:local`.

- [ ] **Step 7: Caddy konfigini tekshirish**

Run:

```bash
MSYS_NO_PATHCONV=1 docker run --rm --entrypoint caddy feruz-web:local \
  validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

Expected: oxirgi qatorda `Valid configuration`, hamda loglar orasida
`automatic HTTPS is completely disabled for server`. Sintaksis xatosi bo'lsa shu
yerda ko'rinadi, konteynerni ishga tushirmasdan.

`MSYS_NO_PATHCONV=1` **Git Bash uchun shart**: usiz `/etc/caddy/Caddyfile`
argumenti `C:/Program Files/Git/etc/caddy/Caddyfile` ga aylanadi va buyruq
"no such file or directory" bilan yiqiladi. Linux/macOS'da bu o'zgaruvchi
zararsiz e'tiborsiz qoldiriladi.

- [ ] **Step 8: Konteynerni ko'tarib, tekshiruvni qayta ishga tushirish**

Run:

```bash
docker run --rm -d -p 8080:80 --name feruz-smoke feruz-web:local
BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
```

Expected: PASS — barcha 8 ta tekshiruv `ok`, exit code 0, oxirida `Barcha tekshiruvlar muvaffaqiyatli`.

Agar `no-cache` tekshiruvlari yiqilsa — `@notAssets` matcher'i noto'g'ri yozilgan; Step 4 ga qaytib tekshiring.

- [ ] **Step 9: Tozalash**

Run:

```bash
docker rm -f feruz-smoke
```

- [ ] **Step 10: Commit**

```bash
git add Dockerfile .dockerignore deploy/Caddyfile.web deploy/smoke-test.sh
git commit -m "feat(deploy): Caddy asosidagi statik SPA image va smoke test"
```

---

### Task 2: Compose stack'lar va markaziy Caddy bloki

**Files:**
- Create: `deploy/docker-compose.prod.yml`
- Create: `deploy/docker-compose.test.yml`
- Create: `deploy/caddy-site.example`

**Interfaces:**
- Consumes: Task 1 dagi image (compose `${WEB_IMAGE}` orqali oladi).
- Produces: serverdagi `$DEPLOY_PATH` ichiga ko'chiriladigan ikkita compose fayl. Ular yonidagi `.env` faylidan ikkita o'zgaruvchini o'qiydi: `WEB_IMAGE` va `COMPOSE_PROJECT_NAME`. Tashqi `caddy_net` tarmog'ida `feruz-web-prod` / `feruz-web-test` alias'larini e'lon qiladi — Task 4 dagi deploy job va markaziy Caddy shu nomlarga tayanadi.

- [ ] **Step 1: Tekshiruv buyrug'ini ishga tushirib, yiqilishini ko'rish**

Run:

```bash
WEB_IMAGE=feruz-web:local docker compose -f deploy/docker-compose.prod.yml config
```

Expected: FAIL — `no such file or directory`.

- [ ] **Step 2: Prod compose faylini yozish**

Create `deploy/docker-compose.prod.yml`:

```yaml
# feruz CRM — PROD stack.
# Bu fayl va yonidagi .env serverga CI tomonidan yuboriladi.
# Serverda QO'LDA tahrirlamang — har deployda ustidan yoziladi.
services:
  web:
    image: ${WEB_IMAGE}
    restart: unless-stopped
    networks:
      caddy_net:
        aliases:
          # Markaziy Caddy shu nom orqali murojaat qiladi. Barqaror interfeys:
          # COMPOSE_PROJECT_NAME o'zgarsa ham bu nom o'zgarmaydi.
          - feruz-web-prod
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"

networks:
  caddy_net:
    external: true
```

- [ ] **Step 3: Test compose faylini yozish**

Create `deploy/docker-compose.test.yml`:

```yaml
# feruz CRM — TEST stack.
# Bu fayl va yonidagi .env serverga CI tomonidan yuboriladi.
# Serverda QO'LDA tahrirlamang — har deployda ustidan yoziladi.
services:
  web:
    image: ${WEB_IMAGE}
    restart: unless-stopped
    networks:
      caddy_net:
        aliases:
          # Markaziy Caddy shu nom orqali murojaat qiladi. Barqaror interfeys:
          # COMPOSE_PROJECT_NAME o'zgarsa ham bu nom o'zgarmaydi.
          - feruz-web-test
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"

networks:
  caddy_net:
    external: true
```

- [ ] **Step 4: Ikkala faylni ham tekshirish**

Run:

```bash
WEB_IMAGE=feruz-web:local COMPOSE_PROJECT_NAME=feruz-prod \
  docker compose -f deploy/docker-compose.prod.yml config
WEB_IMAGE=feruz-web:local COMPOSE_PROJECT_NAME=feruz-test \
  docker compose -f deploy/docker-compose.test.yml config
```

Expected: ikkalasi ham PASS (exit 0) va chiqishda ko'rinadi:
- `image: feruz-web:local` — `${WEB_IMAGE}` almashtirilgan;
- prod chiqishida `feruz-web-prod`, test chiqishida `feruz-web-test` alias'i;
- `caddy_net:` bo'limi ostida `external: true`.

- [ ] **Step 5: Ikki fayl faqat alias bilan farq qilishini tasdiqlash**

Run:

```bash
diff deploy/docker-compose.prod.yml deploy/docker-compose.test.yml
```

Expected: aynan ikkita farq — sarlavha izohidagi `PROD`/`TEST` so'zi va `feruz-web-prod`/`feruz-web-test` alias'i. Boshqa farq bo'lsa, xato: fayllarni moslashtiring.

- [ ] **Step 6: Markaziy Caddy namunasini yozish**

Create `deploy/caddy-site.example`:

```
# Serverdagi MARKAZIY Caddyfile'ga QO'LDA qo'shiladigan bloklar.
# Bu fayl repoda faqat hujjat sifatida turadi — hech qaysi Caddy uni o'qimaydi.
#
# 1. Domenlarni o'zingiznikiga almashtiring.
# 2. Bloklarni serverdagi markaziy Caddyfile'ga ko'chiring.
# 3. Har ikki domen uchun DNS A-yozuvi shu server IP'siga qaratilganini tekshiring
#    (Caddy hal bo'lmaydigan nom uchun sertifikat ololmaydi).
# 4. `caddy reload` (yoki markaziy Caddy konteynerini qayta yuklang).
#
# Markaziy Caddy konteyneri `caddy_net` tarmog'ida bo'lishi SHART, aks holda
# quyidagi nomlar hal bo'lmaydi.

crm.example.com {
	reverse_proxy feruz-web-prod:80
}

test.crm.example.com {
	reverse_proxy feruz-web-test:80
}
```

Siqish (`encode`) ataylab qo'shilmagan — uni konteyner ichidagi Caddy allaqachon bajaradi va javob `Content-Encoding` bilan keladi.

- [ ] **Step 7: Commit**

```bash
git add deploy/docker-compose.prod.yml deploy/docker-compose.test.yml deploy/caddy-site.example
git commit -m "feat(deploy): test va prod compose stacklari, markaziy Caddy namunasi"
```

---

### Task 3: Pipeline — `build`, `quality`, `images`

**Files:**
- Create: `.gitlab-ci.yml`

**Interfaces:**
- Consumes: Task 1 dagi `Dockerfile` (build konteksti — repo ildizi).
- Produces: `WEB_IMAGE` global CI o'zgaruvchisi (`$CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA`) va `SUPABASE_CLI` (`supabase@2`) — Task 4 va Task 5 shularga tayanadi. `.node` yashirin shabloni — npm keshi bilan Node job'lari uchun asos. `images` job'i registry'ga ikkita teg push qiladi.

- [ ] **Step 1: `.gitlab-ci.yml` ning birinchi qismini yozish**

Create `.gitlab-ci.yml`:

```yaml
# feruz CRM — CI/CD
#
# Muhitlar:  test  -> `test` branch
#            prod  -> `main` branch
#
# Dizayn: docs/superpowers/specs/2026-08-17-gitlab-ci-caddy-deploy-design.md
# Runbook: deploy/README.md

stages: [build, images, migrate, functions, deploy]

variables:
  # Tegda branch nomi SHART. `test` `main` ga merge qilinganda SHA bir xil
  # bo'ladi, lekin image'lar ichida TURLI Supabase project bake qilingan —
  # branchsiz teg biri ikkinchisini ustidan yozib yuborardi.
  WEB_IMAGE: $CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA
  WEB_IMAGE_BRANCH_TAG: $CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH
  SUPABASE_CLI: "supabase@2"

# ================= YASHIRIN SHABLONLAR =================

.node:
  image: node:20-bookworm-slim
  cache:
    key:
      files: [package-lock.json]
    paths: [.npm/]
  before_script:
    - npm ci --cache .npm --prefer-offline

# ================= BUILD =================

build:
  extends: .node
  stage: build
  script:
    - npm run build
  rules:
    - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
    - if: '$CI_COMMIT_BRANCH'

quality:
  extends: .node
  stage: build
  # 2026-08-17 holatiga ko'ra mavjud kodda 12 TS xatosi va 31 eslint xatosi bor
  # (src/pages/Students.tsx, src/pages/Teachers.tsx va boshqalar). Ularni tuzatish
  # bu ishning doirasiga kirmaydi. Qarz UI'da ko'rinib tursin, lekin release'ni
  # to'xtatmasin. Kod tozalangach QUYIDAGI QATORNI O'CHIRING — shunda bu haqiqiy
  # sifat darvozasiga aylanadi.
  allow_failure: true
  script:
    - npm run typecheck
    - npm run lint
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
    DOCKER_BUILDKIT: "1"
    DOCKER_TLS_CERTDIR: "/certs"
  before_script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login -u "$CI_REGISTRY_USER" --password-stdin "$CI_REGISTRY"
    - |
      if [ "$CI_COMMIT_BRANCH" = "main" ]; then
        export SUPABASE_URL="$APP_PROD_SUPABASE_URL"
        export SUPABASE_ANON_KEY="$APP_PROD_SUPABASE_ANON_KEY"
      else
        export SUPABASE_URL="$APP_TEST_SUPABASE_URL"
        export SUPABASE_ANON_KEY="$APP_TEST_SUPABASE_ANON_KEY"
      fi
    - |
      if [ -z "$SUPABASE_URL" ] || [ -z "$SUPABASE_ANON_KEY" ]; then
        echo "Supabase CI o'zgaruvchilari yetishmayapti."
        echo "Kerak: APP_PROD_SUPABASE_URL / APP_PROD_SUPABASE_ANON_KEY (main)"
        echo "       APP_TEST_SUPABASE_URL / APP_TEST_SUPABASE_ANON_KEY (test)"
        echo "Eslatma: Protected o'zgaruvchilar faqat protected branchlarda ko'rinadi."
        exit 1
      fi
  script:
    - |
      docker build \
        --build-arg VITE_SUPABASE_URL="$SUPABASE_URL" \
        --build-arg VITE_SUPABASE_ANON_KEY="$SUPABASE_ANON_KEY" \
        -t "$WEB_IMAGE" \
        -t "$WEB_IMAGE_BRANCH_TAG" \
        .
    - docker push "$WEB_IMAGE"
    - docker push "$WEB_IMAGE_BRANCH_TAG"
  rules:
    - if: '$CI_COMMIT_BRANCH == "main" || $CI_COMMIT_BRANCH == "test"'
```

- [ ] **Step 2: YAML sintaksisini tekshirish**

Run:

```bash
npx --yes js-yaml@4 .gitlab-ci.yml > /dev/null && echo "YAML OK"
```

Expected: `YAML OK`. Xato chiqsa, ko'rsatilgan qator raqamiga qarang — eng ehtimolli sabab blok skalyari (`- |`) ichidagi noto'g'ri chekinish.

- [ ] **Step 3: Job tuzilishini tasdiqlash**

Run:

```bash
npx --yes js-yaml@4 .gitlab-ci.yml > ci.json && node -e '
const c = require("./ci.json");
const must = (cond, msg) => { if (!cond) { console.error("FAIL - " + msg); process.exitCode = 1; } else console.log("ok   - " + msg); };
must(JSON.stringify(c.stages) === JSON.stringify(["build","images","migrate","functions","deploy"]), "stages tartibi to'g'ri");
must(c.variables.WEB_IMAGE.includes("$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA"), "WEB_IMAGE tegida branch nomi bor");
must(c.build && !c.build.allow_failure, "build bloklaydi");
must(c.quality && c.quality.allow_failure === true, "quality bloklamaydi");
must(c.images.rules.length === 1 && c.images.rules[0].if.includes("main") && c.images.rules[0].if.includes("test"), "images faqat main/test da ishlaydi");
'; rm -f ci.json
```

Expected: beshta `ok` qatori, exit code 0.

> `ci.json` repo ildizida vaqtincha yaratiladi va darhol o'chiriladi. `/tmp/…`
> ishlatilmaydi: Git Bash `/tmp` ni o'z papkasiga, Windows'dagi Node esa
> `C:\tmp` ga tarjima qiladi va yo'llar mos kelmaydi.

- [ ] **Step 4: Commit**

```bash
git add .gitlab-ci.yml
git commit -m "feat(ci): build, quality va images stagelari"
```

---

### Task 4: Pipeline — SSH shabloni va deploy joblari

**Files:**
- Modify: `.gitlab-ci.yml` (oxiriga qo'shiladi)

**Interfaces:**
- Consumes: Task 3 dagi `WEB_IMAGE` o'zgaruvchisi va `images` job'i; Task 2 dagi `deploy/docker-compose.{prod,test}.yml` fayllari va `feruz-web-{prod,test}` alias'lari.
- Produces: `.ssh` yashirin shabloni — `$SSHCMD` va `$SCPCMD` muhit o'zgaruvchilarini eksport qiladi, Task 5 ishlatmaydi lekin kelajakdagi SSH joblari uchun asos. `deploy:test` / `deploy:prod` joblari serverdagi `$DEPLOY_PATH/.env` faylini ikkita qator bilan yozadi: `COMPOSE_PROJECT_NAME` va `WEB_IMAGE`.

- [ ] **Step 1: Deploy bo'limini `.gitlab-ci.yml` oxiriga qo'shish**

Append to `.gitlab-ci.yml`:

```yaml

# ================= DEPLOY =================

.ssh:
  image: alpine:3.20
  before_script:
    - apk add --no-cache openssh-client
    - mkdir -p ~/.ssh && chmod 700 ~/.ssh
    - printf '%s\n' "$SSH_PRIVATE_KEY" > ~/.ssh/id_deploy && chmod 600 ~/.ssh/id_deploy
    - ssh-keyscan -p "${DEPLOY_PORT:-22}" "$DEPLOY_HOST" >> ~/.ssh/known_hosts
    - export SSHCMD="ssh -i $HOME/.ssh/id_deploy -p ${DEPLOY_PORT:-22} $DEPLOY_USER@$DEPLOY_HOST"
    - export SCPCMD="scp -i $HOME/.ssh/id_deploy -P ${DEPLOY_PORT:-22}"

.deploy_base:
  extends: .ssh
  stage: deploy
  # `needs` EMAS, `dependencies`: `needs` stage tartibini chetlab o'tib, deploy'ni
  # migrate'dan oldin ishga tushirishi mumkin edi. `dependencies` faqat artefakt
  # uzatishni belgilaydi va stage tartibi saqlanadi.
  dependencies: [images]
  script:
    # caddy_net bo'lmasa deploy ma'nosiz — konteyner proxy ortiga tushmaydi.
    # Tarmoq topilmasa docker o'zi non-zero qaytaradi va job shu yerda yiqiladi.
    - $SSHCMD "docker network inspect caddy_net > /dev/null"
    - $SSHCMD "mkdir -p $DEPLOY_PATH"
    - $SCPCMD "deploy/$STACK_FILE" "$DEPLOY_USER@$DEPLOY_HOST:$DEPLOY_PATH/"
    # Serverdagi .env — bu SPA uchun runtime siri yo'q, faqat ikki qator.
    - printf 'COMPOSE_PROJECT_NAME=%s\nWEB_IMAGE=%s\n' "$COMPOSE_PROJECT_NAME" "$WEB_IMAGE" > app.env
    - $SCPCMD app.env "$DEPLOY_USER@$DEPLOY_HOST:$DEPLOY_PATH/.env"
    - $SSHCMD "cd $DEPLOY_PATH && echo '$CI_REGISTRY_PASSWORD' | docker login -u '$CI_REGISTRY_USER' --password-stdin $CI_REGISTRY && docker compose -f $STACK_FILE pull && docker compose -f $STACK_FILE up -d"
    # Bir haftalik image'lar rollback uchun saqlanadi. `-af` filtrsiz ishlatilsa,
    # serverdagi IKKINCHI stack'ning rollback image'lari ham o'chib ketardi.
    - $SSHCMD "docker image prune -af --filter until=168h"

deploy:test:
  extends: .deploy_base
  environment:
    name: testing
  resource_group: testing
  variables:
    STACK_FILE: docker-compose.test.yml
    COMPOSE_PROJECT_NAME: feruz-test
    DEPLOY_PATH: $DEPLOY_PATH_TEST
  rules:
    - if: '$CI_COMMIT_BRANCH == "test"'

deploy:prod:
  extends: .deploy_base
  environment:
    name: production
  resource_group: production
  variables:
    STACK_FILE: docker-compose.prod.yml
    COMPOSE_PROJECT_NAME: feruz-prod
    DEPLOY_PATH: $DEPLOY_PATH_PROD
  rules:
    - if: '$CI_COMMIT_BRANCH == "main"'
```

`STACK_FILE` deb nomlangan, `COMPOSE_FILE` emas — `COMPOSE_FILE` docker compose'ning o'z maxsus o'zgaruvchisi va uni job muhitiga qo'yish kutilmagan xatti-harakatga olib kelishi mumkin.

- [ ] **Step 2: YAML sintaksisini qayta tekshirish**

Run:

```bash
npx --yes js-yaml@4 .gitlab-ci.yml > /dev/null && echo "YAML OK"
```

Expected: `YAML OK`.

- [ ] **Step 3: Deploy joblarining tuzilishini tasdiqlash**

Run:

```bash
npx --yes js-yaml@4 .gitlab-ci.yml > ci.json && node -e '
const c = require("./ci.json");
const must = (cond, msg) => { if (!cond) { console.error("FAIL - " + msg); process.exitCode = 1; } else console.log("ok   - " + msg); };
const t = c["deploy:test"], p = c["deploy:prod"];
must(t.variables.DEPLOY_PATH === "$DEPLOY_PATH_TEST", "deploy:test o'z DEPLOY_PATH ini oladi");
must(p.variables.DEPLOY_PATH === "$DEPLOY_PATH_PROD", "deploy:prod o'z DEPLOY_PATH ini oladi");
must(t.variables.DEPLOY_PATH !== p.variables.DEPLOY_PATH, "test va prod yo'llari boshqacha");
must(t.variables.COMPOSE_PROJECT_NAME !== p.variables.COMPOSE_PROJECT_NAME, "compose project nomlari boshqacha");
must(t.variables.STACK_FILE === "docker-compose.test.yml" && p.variables.STACK_FILE === "docker-compose.prod.yml", "har biri o'z stack faylini ishlatadi");
must(t.rules[0].if.includes("\"test\"") && p.rules[0].if.includes("\"main\""), "branch rule lari to'g'ri");
'; rm -f ci.json
```

Expected: oltita `ok`, exit code 0.

- [ ] **Step 4: Stack fayllar nomlari mavjud fayllarga mos kelishini tekshirish**

Run:

```bash
test -f deploy/docker-compose.test.yml && test -f deploy/docker-compose.prod.yml && echo "stack fayllar joyida"
```

Expected: `stack fayllar joyida`.

- [ ] **Step 5: Commit**

```bash
git add .gitlab-ci.yml
git commit -m "feat(ci): SSH shabloni va test/prod deploy joblari"
```

---

### Task 5: Pipeline — Supabase migration va edge functions

**Files:**
- Create: `supabase/config.toml`
- Modify: `.gitlab-ci.yml` (oxiriga qo'shiladi)

**Interfaces:**
- Consumes: Task 3 dagi `SUPABASE_CLI` o'zgaruvchisi.
- Produces: `.supabase`, `.migrate_base`, `.functions_base` yashirin shablonlari; `migrate:test`, `migrate:prod`, `functions:test`, `functions:prod` joblari. Har bir job `SUPABASE_PROJECT_REF` va `SUPABASE_DB_PASSWORD` job-darajali o'zgaruvchilarini o'rnatadi; CLI `SUPABASE_ACCESS_TOKEN` va `SUPABASE_DB_PASSWORD` ni muhitdan o'zi o'qiydi.

- [ ] **Step 1: `supabase/config.toml` yozish**

Create `supabase/config.toml`:

```toml
# Supabase CLI konfiguratsiyasi.
# `project_id` — faqat lokal identifikator. CI da haqiqiy project
# `--project-ref` bayrog'i orqali tanlanadi (test va prod uchun alohida).
project_id = "feruz-crm"

[functions.telegram-chat]
# Telegram webhook JWT yubormaydi. Tekshiruv yoqilsa webhook 401 oladi va
# chat butunlay ishlamay qoladi. Bu qiymatni O'ZGARTIRMANG.
verify_jwt = false

[functions.approve-registration]
# Ilova ichidan, foydalanuvchi JWT'si bilan chaqiriladi.
verify_jwt = true
```

- [ ] **Step 2: TOML tuzilishini tasdiqlash**

Run:

Izoh qatorlari soniga bog'liq bo'lmasligi uchun bo'lim chegarasi bo'yicha o'qiladi
(`grep -A<N>` mo'rt: bo'limga yana bitta izoh qo'shilsa tekshiruv yolg'on yiqiladi):

```bash
check_fn() {
  awk -v sec="[functions.$1]" '
    $0 == sec { inside = 1; next }
    /^\[/ { inside = 0 }
    inside && /^verify_jwt/ { print $3 }
  ' supabase/config.toml
}
tc=$(check_fn telegram-chat); ar=$(check_fn approve-registration)
echo "telegram-chat verify_jwt = $tc"
echo "approve-registration verify_jwt = $ar"
[ "$tc" = "false" ] && [ "$ar" = "true" ] && echo "config.toml OK"
```

Expected: `telegram-chat verify_jwt = false`, `approve-registration verify_jwt = true`,
so'ng `config.toml OK`.

- [ ] **Step 3: Supabase bo'limini `.gitlab-ci.yml` oxiriga qo'shish**

Append to `.gitlab-ci.yml`:

```yaml

# ================= SUPABASE =================
# CLI SUPABASE_ACCESS_TOKEN va SUPABASE_DB_PASSWORD ni muhitdan o'zi o'qiydi,
# shuning uchun ular bayroq sifatida uzatilmaydi.

.supabase:
  image: node:20-bookworm-slim
  before_script:
    - |
      if [ -z "$SUPABASE_ACCESS_TOKEN" ]; then
        echo "SUPABASE_ACCESS_TOKEN CI o'zgaruvchisi o'rnatilmagan."
        exit 1
      fi
    - |
      if [ -z "$SUPABASE_PROJECT_REF" ]; then
        echo "SUPABASE_PROJECT_REF bo'sh — SUPABASE_TEST_PROJECT_REF yoki"
        echo "SUPABASE_PROD_PROJECT_REF o'rnatilmagan bo'lishi mumkin."
        exit 1
      fi
    - npx --yes $SUPABASE_CLI --version

.migrate_base:
  extends: .supabase
  stage: migrate
  script:
    - npx --yes $SUPABASE_CLI link --project-ref "$SUPABASE_PROJECT_REF"
    - npx --yes $SUPABASE_CLI db push

.functions_base:
  extends: .supabase
  stage: functions
  script:
    # Nomsiz `deploy` barcha funksiyalarni yuboradi va supabase/config.toml
    # dagi verify_jwt sozlamalarini hisobga oladi.
    - npx --yes $SUPABASE_CLI functions deploy --project-ref "$SUPABASE_PROJECT_REF"

# --- test muhiti ---

migrate:test:
  extends: .migrate_base
  environment:
    name: testing
  resource_group: testing
  variables:
    SUPABASE_PROJECT_REF: $SUPABASE_TEST_PROJECT_REF
    SUPABASE_DB_PASSWORD: $SUPABASE_TEST_DB_PASSWORD
  rules:
    # Migration fayli o'zgarganda AVTOMATIK va bloklovchi: migration yiqilsa
    # yangi frontend eski sxema ustiga chiqmasligi kerak.
    - if: '$CI_COMMIT_BRANCH == "test"'
      changes: [supabase/migrations/**/*]
      when: on_success
    # Aks holda qo'lda bosiladigan tugma. allow_failure SHART, aks holda
    # bosilmagan manual job pipeline'ni bloklab qo'yadi.
    - if: '$CI_COMMIT_BRANCH == "test"'
      when: manual
      allow_failure: true

functions:test:
  extends: .functions_base
  environment:
    name: testing
  resource_group: testing
  variables:
    SUPABASE_PROJECT_REF: $SUPABASE_TEST_PROJECT_REF
  rules:
    - if: '$CI_COMMIT_BRANCH == "test"'
      changes: [supabase/functions/**/*]
      when: on_success
    - if: '$CI_COMMIT_BRANCH == "test"'
      when: manual
      allow_failure: true

# --- prod muhiti ---

migrate:prod:
  extends: .migrate_base
  environment:
    name: production
  resource_group: production
  variables:
    SUPABASE_PROJECT_REF: $SUPABASE_PROD_PROJECT_REF
    SUPABASE_DB_PASSWORD: $SUPABASE_PROD_DB_PASSWORD
  rules:
    - if: '$CI_COMMIT_BRANCH == "main"'
      changes: [supabase/migrations/**/*]
      when: on_success
    - if: '$CI_COMMIT_BRANCH == "main"'
      when: manual
      allow_failure: true

functions:prod:
  extends: .functions_base
  environment:
    name: production
  resource_group: production
  variables:
    SUPABASE_PROJECT_REF: $SUPABASE_PROD_PROJECT_REF
  rules:
    - if: '$CI_COMMIT_BRANCH == "main"'
      changes: [supabase/functions/**/*]
      when: on_success
    - if: '$CI_COMMIT_BRANCH == "main"'
      when: manual
      allow_failure: true
```

- [ ] **Step 4: YAML sintaksisini tekshirish**

Run:

```bash
npx --yes js-yaml@4 .gitlab-ci.yml > /dev/null && echo "YAML OK"
```

Expected: `YAML OK`.

- [ ] **Step 5: `allow_failure` semantikasini tasdiqlash**

Bu eng oson buziladigan joy — avtomatik tarmoq bloklashi, manual tarmoq bloklamasligi kerak.

Run:

```bash
npx --yes js-yaml@4 .gitlab-ci.yml > ci.json && node -e '
const c = require("./ci.json");
const must = (cond, msg) => { if (!cond) { console.error("FAIL - " + msg); process.exitCode = 1; } else console.log("ok   - " + msg); };
for (const name of ["migrate:test","migrate:prod","functions:test","functions:prod"]) {
  const r = c[name].rules;
  must(r.length === 2, name + ": ikkita rule");
  must(r[0].changes && r[0].when === "on_success" && !r[0].allow_failure, name + ": avtomatik tarmoq bloklaydi");
  must(r[1].when === "manual" && r[1].allow_failure === true, name + ": manual tarmoq bloklamaydi");
}
must(c["migrate:test"].variables.SUPABASE_PROJECT_REF !== c["migrate:prod"].variables.SUPABASE_PROJECT_REF, "test va prod turli Supabase project ishlatadi");
'; rm -f ci.json
```

Expected: o'n uchta `ok`, exit code 0.

- [ ] **Step 6: Butun pipeline'ni GitLab CI Lint bilan tekshirish**

Bu birinchi haqiqiy, GitLab tomonidan tasdiqlangan tekshiruv. `glab` o'rnatilgan bo'lsa:

```bash
glab ci lint
```

Aks holda: GitLab veb-interfeysida loyihaning **CI/CD → Editor → Lint** sahifasiga `.gitlab-ci.yml` mazmunini joylashtiring va **Validate** bosing.

Expected: `Configuration is valid` (yoki `✓ CI/CD YAML is valid`).

- [ ] **Step 7: Commit**

```bash
git add supabase/config.toml .gitlab-ci.yml
git commit -m "feat(ci): Supabase migration va edge function deploy joblari"
```

---

### Task 6: Runbook

**Files:**
- Create: `deploy/README.md`

**Interfaces:**
- Consumes: Task 1–5 dagi barcha fayllar, job nomlari va o'zgaruvchi nomlari.
- Produces: operator uchun yagona ma'lumot manbai. Task 7 shu hujjatdagi qadamlar bo'yicha bajariladi.

- [ ] **Step 1: Runbook yozish**

Create `deploy/README.md`:

````markdown
# feruz CRM — Deploy Runbook

Ilova sof frontend SPA. Backend — Supabase (hosted). Serverda faqat statik
fayllarni beruvchi Caddy konteyneri turadi.

| Muhit | Branch | Compose project | Network alias | Stack fayli |
|---|---|---|---|---|
| test | `test` | `feruz-test` | `feruz-web-test` | `docker-compose.test.yml` |
| prod | `main` | `feruz-prod` | `feruz-web-prod` | `docker-compose.prod.yml` |

Pipeline stage'lari: `build → images → migrate → functions → deploy`.

## Odatiy release

`test` branchga push qiling → `build` → `images` → `deploy:test` avtomatik ishlaydi.
Tekshirib bo'lgach `main` ga merge qiling → xuddi shu oqim prod uchun.

`supabase/migrations/**` o'zgargan bo'lsa `migrate:*` avtomatik ishlaydi va u
yiqilsa `deploy` ishga tushmaydi. `supabase/functions/**` o'zgarganda `functions:*`
avtomatik ishlaydi. Ikkalasi ham o'zgarish bo'lmaganda qo'lda bosiladigan tugma
sifatida turadi.

## Birinchi marta o'rnatish

1. **Server tayyorgarligi.** Docker va compose o'rnatilgan bo'lsin; deploy
   foydalanuvchisi `docker` guruhida bo'lsin; 22 (yoki maxsus SSH porti), 80, 443
   portlari ochiq bo'lsin. `caddy_net` tarmog'i mavjudligini tekshiring:
   ```bash
   docker network inspect caddy_net > /dev/null && echo mavjud
   ```
2. **DNS.** Test va prod domenlari uchun A-yozuvlari shu server IP'siga qaratilsin.
   Caddy hal bo'lmaydigan nom uchun Let's Encrypt sertifikatini ololmaydi.
   Cloudflare ishlatilsa: yo DNS-only (kulrang bulut), yoki proxied (to'q sariq)
   + SSL rejimi **Full (strict)**.
3. **Markaziy Caddy.** `deploy/caddy-site.example` dagi bloklarni serverdagi
   markaziy Caddyfile'ga ko'chiring, domenlarni almashtiring, `caddy reload`.
   Markaziy Caddy konteyneri `caddy_net` da bo'lishi shart.
4. **GitLab o'zgaruvchilari.** Quyidagi jadvalni to'ldiring.
5. **Protected branchlar.** GitLab → Settings → Repository → Protected branches:
   `main` va `test` protected qilinsin, aks holda Protected o'zgaruvchilar
   joblarga ko'rinmaydi.
6. **Birinchi deploy.** `test` branchni yarating va push qiling. `deploy:test`
   o'tgach saytni test domenida oching.
7. **Migration tarixini moslashtirish** (pastdagi bo'limga qarang) — `migrate:test`
   ni AVTOMATIK ishga tushirishdan oldin.

## GitLab CI/CD Variables

Settings → CI/CD → Variables.

### CI-ichki

| O'zgaruvchi | Namuna | Masked | Protected |
|---|---|---|---|
| `SSH_PRIVATE_KEY` | deploy kalitining to'liq mazmuni | ha | ha |
| `DEPLOY_HOST` | `203.0.113.10` | yo'q | ha |
| `DEPLOY_USER` | `deploy` | yo'q | ha |
| `DEPLOY_PORT` | `22` (ixtiyoriy, default 22) | yo'q | ha |
| `DEPLOY_PATH_PROD` | `/opt/feruz-prod` | yo'q | ha |
| `DEPLOY_PATH_TEST` | `/opt/feruz-test` | yo'q | ha |

`DEPLOY_PATH_TEST` va `DEPLOY_PATH_PROD` **boshqa-boshqa papka** bo'lishi shart —
bir xil bo'lsa ikkala stack bir-birining `.env` faylini ustidan yozadi.

Server SSH host kaliti deploy paytida `ssh-keyscan` bilan olinadi, oldindan
kiritish shart emas.

### Frontend (build vaqtida bundle ichiga kiradi)

| O'zgaruvchi | Izoh |
|---|---|
| `APP_PROD_SUPABASE_URL` | prod Supabase project URL'i |
| `APP_PROD_SUPABASE_ANON_KEY` | prod anon key |
| `APP_TEST_SUPABASE_URL` | test Supabase project URL'i |
| `APP_TEST_SUPABASE_ANON_KEY` | test anon key |

Anon key maxfiy emas — u baribir bundle ichida ochiq turadi.

### Supabase CLI

| O'zgaruvchi | Izoh | Masked |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | akkaunt darajasidagi token, bitta | ha |
| `SUPABASE_PROD_PROJECT_REF` | prod project ref | yo'q |
| `SUPABASE_TEST_PROJECT_REF` | test project ref | yo'q |
| `SUPABASE_PROD_DB_PASSWORD` | prod DB paroli | ha |
| `SUPABASE_TEST_DB_PASSWORD` | test DB paroli | ha |

`CI_REGISTRY*` o'zgaruvchilarini GitLab avtomatik beradi.

## Migration tarixini birinchi marta moslashtirish

Mavjud 17 ta migration Bolt/dashboard orqali qo'llanilgan bo'lishi mumkin, ya'ni
Supabase'dagi `supabase_migrations.schema_migrations` jadvalida qayd etilmagan.
U holda birinchi `db push` hammasini qaytadan qo'llashga urinib, `already exists`
xatosi bilan yiqiladi.

Lokal mashinada, avval **test** projectida:

```bash
export SUPABASE_ACCESS_TOKEN=<token>
export SUPABASE_DB_PASSWORD=<test-db-parol>
npx --yes supabase@2 link --project-ref <test-project-ref>
npx --yes supabase@2 migration list
```

Chiqishda `Local` ustunida bor, `Remote` ustunida yo'q versiyalar ko'rinadi.
Agar ular haqiqatda allaqachon qo'llangan bo'lsa, har biri uchun:

```bash
npx --yes supabase@2 migration repair --status applied <version>
```

`migration list` toza bo'lgach `migrate:test` job'ini qo'lda ishga tushiring.
So'ng xuddi shu jarayonni **prod** projectida takrorlang.

## Rollback

Serverga kiring va `.env` dagi image pinini oldingi tegga o'zgartiring:

```bash
cd /opt/feruz-prod
grep WEB_IMAGE .env                 # joriy pin
# GitLab → Packages & Registry → Container Registry dan oldingi tegni oling
sed -i 's|^WEB_IMAGE=.*|WEB_IMAGE=registry.gitlab.com/<group>/<project>/web:main-<eski-sha>|' .env
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

Muqobil: eski yashil pipeline'ning `deploy:prod` job'ini qayta ishga tushiring.

Image'lar bir hafta saqlanadi (`docker image prune -af --filter until=168h`),
undan eskisi serverdan o'chgan bo'lsa ham registry'dan `pull` qilinadi.

## Yangi domen qo'shish yoki o'zgartirish

Domenlar repoda saqlanmaydi — ular markaziy Caddyfile'ning bir qismi.
DNS A-yozuvini serverga qarating, markaziy Caddyfile'dagi blokni tahrirlang,
`caddy reload`. CI o'zgarishi shart emas.

## Yangi serverga ko'chish

1. Yangi serverda Docker, `caddy_net` tarmog'i va markaziy Caddy'ni tayyorlang.
2. DNS A-yozuvlarini yangi IP'ga qarating.
3. GitLab o'zgaruvchilarini yangilang: `DEPLOY_HOST`, `DEPLOY_PORT`,
   `SSH_PRIVATE_KEY`, `DEPLOY_USER`, `DEPLOY_PATH_TEST`, `DEPLOY_PATH_PROD`.
4. `test` ga push qiling, so'ng `main`.

Repo kodida hech narsa o'zgarmaydi.

## Ma'lum texnik qarz

`quality` job'i (`typecheck` + `lint`) hozircha `allow_failure: true` bilan
ishlaydi: 2026-08-17 holatiga ko'ra kodda 12 TS va 31 eslint xatosi bor
(`src/pages/Students.tsx`, `src/pages/Teachers.tsx` va boshqalar). Kod
tozalangach `.gitlab-ci.yml` dagi `quality` job'idan `allow_failure: true`
qatorini o'chiring.

## Lokal tekshirish

```bash
docker build --build-arg VITE_SUPABASE_URL=https://example.supabase.co \
             --build-arg VITE_SUPABASE_ANON_KEY=dummy -t feruz-web:local .
docker run --rm -d -p 8080:80 --name feruz-smoke feruz-web:local
BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
docker rm -f feruz-smoke
```
````

- [ ] **Step 2: Runbook'dagi barcha fayl havolalari mavjudligini tekshirish**

Run:

```bash
for f in Dockerfile .dockerignore deploy/Caddyfile.web deploy/smoke-test.sh \
         deploy/docker-compose.prod.yml deploy/docker-compose.test.yml \
         deploy/caddy-site.example supabase/config.toml .gitlab-ci.yml; do
  test -f "$f" && echo "ok   - $f" || echo "FAIL - $f yo'q"
done
```

Expected: to'qqizta `ok`, birorta `FAIL` yo'q.

- [ ] **Step 3: Runbook'dagi o'zgaruvchi nomlari `.gitlab-ci.yml` dagilarga mos kelishini tekshirish**

Run:

```bash
for v in SSH_PRIVATE_KEY DEPLOY_HOST DEPLOY_USER DEPLOY_PORT DEPLOY_PATH_PROD \
         DEPLOY_PATH_TEST APP_PROD_SUPABASE_URL APP_PROD_SUPABASE_ANON_KEY \
         APP_TEST_SUPABASE_URL APP_TEST_SUPABASE_ANON_KEY SUPABASE_ACCESS_TOKEN \
         SUPABASE_PROD_PROJECT_REF SUPABASE_TEST_PROJECT_REF \
         SUPABASE_PROD_DB_PASSWORD SUPABASE_TEST_DB_PASSWORD; do
  grep -q "$v" .gitlab-ci.yml && grep -q "$v" deploy/README.md \
    && echo "ok   - $v" || echo "FAIL - $v ikkala faylda yo'q"
done
```

Expected: o'n beshta `ok`. `FAIL` bo'lsa — runbook'da yozilgan o'zgaruvchi
pipeline'da ishlatilmayapti (yoki aksincha); nomlarni moslashtiring.

- [ ] **Step 4: Commit**

```bash
git add deploy/README.md
git commit -m "docs(deploy): runbook — release, rollback, migration, ozgaruvchilar"
```

---

### Task 7: Uchidan-uchiga ishga tushirish (operator taski)

Bu task **odam tomonidan** bajariladi: GitLab va server ustidan huquq talab
qilinadi, agent uni o'zi bajara olmaydi. Har qadamda natijani tekshiring.

**Files:** hech qanday fayl o'zgarmaydi (agar tekshiruv paytida xato topilsa,
tegishli taskga qaytiladi).

**Interfaces:**
- Consumes: Task 1–6 dagi hamma narsa, ayniqsa `deploy/README.md` runbook'i.
- Produces: ishlaydigan test va prod muhitlari.

- [ ] **Step 1: Server tayyorgarligini tekshirish**

Serverda:

```bash
docker network inspect caddy_net > /dev/null && echo "caddy_net mavjud"
docker ps --filter name=caddy --format '{{.Names}}\t{{.Networks}}'
```

Expected: `caddy_net mavjud`, va markaziy Caddy konteyneri ro'yxatda `caddy_net`
tarmog'i bilan ko'rinadi. Ko'rinmasa — markaziy Caddy'ni `caddy_net` ga ulang.

- [ ] **Step 2: GitLab o'zgaruvchilarini kiritish**

`deploy/README.md` dagi uchta jadvalni to'ldiring. So'ng `main` va `test`
branchlarni protected qiling.

Expected: Settings → CI/CD → Variables sahifasida 15 ta o'zgaruvchi
(`DEPLOY_PORT` ixtiyoriy — 22 dan farq qilsa kerak); maxfiylari Masked belgisi bilan.

- [ ] **Step 3: Markaziy Caddy blokini qo'shish**

`deploy/caddy-site.example` dagi bloklarni haqiqiy domenlar bilan markaziy
Caddyfile'ga ko'chiring va `caddy reload` qiling.

Expected: `caddy reload` xatosiz o'tadi. Hozircha domen 502 qaytaradi — bu
kutilgan holat, konteyner hali yo'q.

- [ ] **Step 4: Migration tarixini moslashtirish — push qilishdan OLDIN**

> Bu qadam **push'dan oldin** bajarilishi shart. GitLab yangi branch birinchi
> marta push qilinganda `changes:` qoidasini "hamma fayl o'zgargan" deb baholaydi,
> ya'ni `migrate:test` **avtomatik** ishga tushadi. U bloklovchi tarmoqda, shuning
> uchun migration tarixi mos kelmasa `deploy:test` umuman ishga tushmaydi.

Lokal mashinada, avval **test** projecti uchun:

```bash
export SUPABASE_ACCESS_TOKEN=<token>
export SUPABASE_DB_PASSWORD=<test-db-parol>
npx --yes supabase@2 link --project-ref <test-project-ref>
npx --yes supabase@2 migration list
```

`Local` ustunida bor, `Remote` ustunida yo'q versiyalar uchun — agar ular
haqiqatda allaqachon qo'llangan bo'lsa:

```bash
npx --yes supabase@2 migration repair --status applied <version>
```

`migration list` toza bo'lgunicha takrorlang. So'ng **prod** projecti uchun ham
xuddi shuni bajaring (`main` ga merge qilinganda `migrate:prod` ham avtomatik
ishga tushadi).

Expected: ikkala projectda ham `migration list` chiqishida `Local` va `Remote`
ustunlari mos keladi.

- [ ] **Step 5: `test` branchni yaratib push qilish**

```bash
git checkout -b test
git push -u origin test
```

Expected: GitLab'da pipeline boshlanadi.

- [ ] **Step 6: `build` va `images` joblarini kuzatish**

Expected: `build` yashil; `quality` sariq (kutilgan — texnik qarz);
`images` yashil va oxirida ikkita `docker push` muvaffaqiyatli.

`images` "Supabase CI o'zgaruvchilari yetishmayapti" deb yiqilsa — o'zgaruvchilar
Protected qilingan, lekin `test` branch protected emas. Step 2 ga qayting.

- [ ] **Step 7: `migrate:test` va `functions:test` avtomatik o'tishini kuzatish**

Birinchi push'da ikkalasi ham avtomatik ishga tushadi (yangi branchda hamma fayl
"o'zgargan" hisoblanadi).

Expected: ikkalasi ham yashil. `migrate:test` `already exists` bilan yiqilsa —
Step 4 to'liq bajarilmagan; migration tarixini moslashtirib, job'ni qayta
ishga tushiring.

- [ ] **Step 8: `deploy:test` job'ini kuzatish**

Expected: yashil. Serverda tekshiring:

```bash
cd /opt/feruz-test && cat .env && docker compose -f docker-compose.test.yml ps
```

`.env` da aynan ikkita qator (`COMPOSE_PROJECT_NAME`, `WEB_IMAGE`), `ps` da `web`
servisi `running` holatida.

- [ ] **Step 9: Test saytini brauzerda tekshirish**

Test domenini oching.

Expected:
- sayt yuklanadi va HTTPS ishlaydi (qulf belgisi);
- ichki sahifaga o'tib **brauzerni yangilang** — 404 emas, sahifa yuklanadi
  (SPA fallback markaziy Caddy orqali ham ishlaydi);
- DevTools → Network → biror `/assets/*.js` so'rovi:
  `cache-control: public, max-age=31536000, immutable`;
- DevTools → Network → hujjat so'rovi: `cache-control: no-cache`;
- login qilib ko'ring va DevTools → Network'da so'rovlar **test** Supabase
  project URL'iga ketayotganini tasdiqlang (prod emas!).

- [ ] **Step 10: Telegram webhook'ni tekshirish**

Step 7 da `functions:test` allaqachon deploy qilgan. Webhook JWT talab
qilmasligini tasdiqlang:

```bash
curl -i -X POST https://<test-project-ref>.supabase.co/functions/v1/telegram-chat \
  -H 'Content-Type: application/json' -d '{}'
```

Expected: **401 EMAS**. 401 kelsa — `supabase/config.toml` dagi
`verify_jwt = false` qo'llanmagan; Task 5 Step 1 ga qayting.

- [ ] **Step 11: Rollback mashqi**

`test` branchga ikkinchi marta push qiling (masalan runbook'ga bir qator izoh
qo'shib), yangi image chiqsin. So'ng serverda `.env` dagi `WEB_IMAGE` ni
**birinchi** deploy tegiga qaytaring va `pull && up -d` qiling.

Expected: eski versiya qaytadi. Bu rollback yo'li haqiqatan ishlashini
tasdiqlaydi — prodda kerak bo'lganda birinchi marta sinab ko'rmaslik uchun.

- [ ] **Step 12: `main` ga merge qilish**

`ci/gitlab-caddy-deploy` → `test` → `main` oqimi bo'yicha merge qiling.

Expected: prod pipeline'i `build → images → migrate:prod → functions:prod →
deploy:prod` yashil o'tadi. `migrate:prod` va `functions:prod` ham avtomatik
ishga tushadi — Step 4 da prod migration tarixi moslashtirilgani uchun o'tishi kerak.

- [ ] **Step 13: Prod saytini tekshirish**

Step 9 va Step 10 dagi barcha tekshiruvlarni prod domenida va prod Supabase
project'ida takrorlang, ayniqsa Supabase so'rovlari **prod** URL'iga
ketayotganini (test emas!).

---

## Yakuniy holat

Bu reja tugagach:

- `test` branchga har push test muhitiga avtomatik chiqadi;
- `main` ga har merge prod muhitiga avtomatik chiqadi;
- ikkala muhit ham o'z Supabase projectiga ulanadi va image teglari aralashmaydi;
- statik fayllarni Caddy beradi, nginx umuman ishlatilmaydi;
- rollback bir buyruq bilan bajariladi va sinab ko'rilgan;
- `quality` job'i texnik qarzni ko'rsatib turadi, lekin release'ni to'xtatmaydi.
