# Monorepo deploy'ini qayta qurish — dizayn

**Sana:** 2026-08-31
**Holat:** amalga oshirildi (2026-09-01), **17–19-bo'limlardagi o'zgartirishlar bilan**
**Namuna:** `ielts-mock` loyihasidagi `.gitlab-ci.yml` + `deploy/` naqshi
**Bekor qiladi:** `docs/superpowers/specs/2026-08-17-gitlab-ci-caddy-deploy-design.md`

> ⚠️ **Eskirgan bo'limlar — oxiridagi o'zgartirishlarni o'qing:**
>
> - **8 va 13** — `APP_*` → `.env` render mexanizmi. U hech qachon ishga
>   tushmadi; sirlar serverda qo'lda boshqariladi → **17-bo'lim**.
> - **10**, va 6-bo'limning `Caddyfile.web` qatori — web konteyneri endi
>   nginx'da → **18-bo'lim**.
> - **5-bo'limning 4-bandi** (`APP_TIMEZONE` to'qnashuvi) endi faqat tarixiy
>   sabab: `APP_*` renderi yo'q, lekin `APP_TIMEZONE` hamon compose'da qoladi.
>
> 19-bo'lim — shu ish davomida topilgan, deploy'ga tegishli bo'lmagan
> `nest build` nuqsoni.

## 1. Nima uchun qayta ko'rilmoqda

2026-08-17 dizayni **sof frontend SPA + hosted Supabase** uchun yozilgan edi. O'shandan
keyin repo butunlay boshqa ilovaga aylandi:

| O'sha paytda | Hozir |
|---|---|
| Vite SPA, backend yo'q | pnpm monorepo: `apps/api` (NestJS + TypeORM), `apps/web` (SPA), 5 ta package |
| npm + `package-lock.json` | pnpm 11.24.0 + `pnpm-lock.yaml` (npm/yarn ishlamaydi) |
| Node 20 | `engines.node >= 22` |
| Ma'lumotlar bazasi — Supabase (hosted) | O'z Postgres konteyneri, RLS, `crm_app`/`crm_admin` rollari |
| Migration — `supabase db push` | TypeORM migration'lari |
| **Runtime sir yo'q** | ~15 ta runtime sir (JWT, encryption key, DB parollari, R2, Eskiz, Telegram) |

Oxirgi qator eski dizaynning markaziy qarorini bekor qiladi. Eski spec 4-bo'limda
`APP_*` → `.env` render mexanizmini **ataylab olib tashlagan** edi:

> «Bu yerda **runtime sir umuman yo'q** — Supabase URL/key bundle ichiga build
> vaqtida kiradi. ... `APP_*` → `.env` render mexanizmi ataylab olib tashlandi (YAGNI).»

Bu asos endi yo'q. Mexanizm qaytarilishi kerak.

## 2. Boshlang'ich holat auditi

Repoda **ikkita bir-biriga qarama-qarshi deploy hikoyasi** bor.

### 2a. Supabase davridan qolgan, endi yaroqsiz fayllar

| Fayl | Muammo |
|---|---|
| `.gitlab-ci.yml` | `npm ci` + `package-lock.json` (ikkisi ham yo'q); butun `migrate`/`functions` stage'lari olib tashlangan Supabase'ni deploy qiladi |
| `Dockerfile` (root) | `npm ci` bilan Supabase SPA'sini quradi, `VITE_SUPABASE_*` ni bake qiladi; `apps/web/Dockerfile` uni allaqachon almashtirgan |
| `deploy/README.md` | «Backend — Supabase (hosted)» deydi, 15 ta Supabase CI o'zgaruvchisini hujjatlashtiradi |
| `deploy/docker-compose.prod.yml` / `.test.yml` | faqat `web` servisi — API ham, Postgres ham yo'q |
| `deploy/smoke-test.sh` | `--build-arg VITE_SUPABASE_URL` bilan quradi (tekshiruvlarning **mazmuni** hamon to'g'ri) |

### 2b. Yangi stack

`docker-compose.prod.yml` (root) — `db` + `api`, lekin:

- image **serverda** quriladi (`up -d --build`) — registry yo'q, CI yo'q
- `web` servisi yo'q
- faqat prod; test muhiti yo'q
- `apps/api/.env.production` ni serverda qo'lda tahrirlash talab qiladi

### 2c. Ishlaydigan qismlar

`apps/api/Dockerfile` va `apps/web/Dockerfile` — ikkisi ham pnpm monorepo'ga to'g'ri
sozlangan. Ular saqlanadi (`apps/web` ga runtime bosqichi qo'shiladi).

### 2d. Aniqlangan haqiqiy nuqsonlar

1. **Prod'da migration ishlatishning yo'li yo'q.** `apps/api/package.json:14`:
   `"migration:run": "pnpm typeorm migration:run"`, `typeorm` esa
   `typeorm-ts-node-commonjs`. Lekin `ts-node` — devDependency, runtime image esa
   `pnpm deploy --prod` natijasi. Ya'ni image ichida `migration:run` **ishlamaydi**.
2. `apps/api/Dockerfile:44` xom `src/database/migrations/*.ts` ni ko'chiradi va
   izohda «Migrations are run from the compiled output, not ts-node» deb yozadi —
   ikkisi bir-biriga qarama-qarshi. Hech narsa bu `.ts` fayllarni o'qiy olmaydi.
3. `.env.example` da `R2_ENDPOINT` yo'q, lekin `src/config/env.ts:94` dagi R2
   all-or-none guruhi uni **talab qiladi** — ya'ni `.env.example` bo'yicha
   to'ldirilgan R2 konfiguratsiyasi validatsiyada yiqiladi. Shuningdek
   `TELEGRAM_BOT_TOKEN`, `TELEGRAM_GROUP_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET` yo'q.

## 3. Qabul qilingan qarorlar

Foydalanuvchi bilan kelishilgan, muhokama yopilgan:

1. **Ikkita muhit** — `test` branch → test stack, `main` → prod stack (`ielts-mock` kabi).
2. **Routing — `caddy_net` + network alias.** Markaziy Caddy konteynerlarga **nom
   orqali** murojaat qiladi. Hech qanday port publish qilinmaydi. `127.0.0.1:PORT`
   varianti (hozirgi root compose va CLAUDE.md dagi) rad etildi: test+prod uchun
   4+ portni qo'lda hisoblash va boshqa loyihalar bilan to'qnashuv xavfi.
3. **`deploy/` — prod uchun yagona haqiqat manbasi.** Root `docker-compose.prod.yml`
   o'chiriladi, aks holda «ikki qarama-qarshi hikoya» muammosi qaytadi.

## 4. Arxitektura

```
Internet ──► markaziy Caddy (80/443, TLS, caddy_net)
   │
   ├─ eduway.uz          /api/*, /socket.io/*  ──► eduway-api-prod:3000
   │                     qolgan hammasi        ──► eduway-web-prod:80
   │
   └─ test.eduway.uz     /api/*, /socket.io/*  ──► eduway-api-test:3000
                         qolgan hammasi        ──► eduway-web-test:80

Har bir stack ichida:
   internal tarmoq ──► db  (port publish QILINMAYDI, faqat servis nomi bilan)
```

Ikki stack `COMPOSE_PROJECT_NAME` (`eduway-prod` / `eduway-test`) va alohida
`DEPLOY_PATH` bilan ajratiladi. Compose loyiha nomini volume va tarmoq nomlariga
prefiks qiladi (`eduway-prod_pgdata`), shuning uchun to'qnashuv bo'lmaydi.

**Nima uchun network alias, `container_name` emas:** alias `COMPOSE_PROJECT_NAME` ga
bog'liq emas va markaziy Caddy uchun barqaror manzil beradi.

`main.ts:29` da `app.set('trust proxy', 1)` — aynan bitta hop, ya'ni markaziy Caddy.
Bu to'g'ri: zanjir bitta proxy'dan iborat.

## 5. `ielts-mock`dan ataylab farq qiladigan joylar

Nusxa ko'chirish emas — har biri **shu host** uchun haqiqiy xavf.

1. **`docker image prune -af` → `prune -f --filter until=168h`.**
   `ielts-mock` filtrsiz `-af` ishlatadi. `-a` ishlayotgan konteynerga bog'lanmagan
   **har qanday** image'ni o'chiradi — CLAUDE.md aytganidek bu host «boshqa
   loyihalarni ham xizmat qiladi — ularga tegmang», ya'ni ularning rollback
   image'lari yo'q bo'lardi. `feruz`ning eski CI'sida filtr to'g'ri qo'yilgan edi.
   Dangling-only + 168h saqlanadi.

2. **`db` hech qanday port publish qilmaydi.**
   `ielts-mock` `5432:5432` / `5433:5432` beradi. Bu yerda hostda allaqachon boshqa
   Postgres 5432 da turadi, API esa `db` ga `internal` tarmoqda servis nomi bilan
   ulanadi. Host porti kerak emas.

3. **`seed` stage'i yo'q.**
   `ielts-mock`da u `seed-guard.ts` ortida turadi. `feruz`ning seed'i ikkita demo
   organizatsiyani `seed-password-123` paroli bilan yaratadi va prod uchun **hech
   qanday himoyasi yo'q**. Shuning uchun bosiladigan tugma ham bo'lmaydi.

4. **`APP_TIMEZONE` compose'da, CI o'zgaruvchisi orqali emas.**
   Bu haqiqiy to'qnashuv: `env | grep '^APP_' | sed 's/^APP_//'` renderi
   `APP_TIMEZONE` nomli GitLab o'zgaruvchisini `TIMEZONE=` ga aylantiradi — nom
   xato. To'g'ri ishlashi uchun `APP_APP_TIMEZONE` deb nomlash kerak bo'lardi.
   U sir emas va `Asia/Tashkent` default'i bor, shuning uchun compose'ning
   `environment:` blokiga yoziladi va tuzoq yo'qoladi.

5. **`web` image build-arg olmaydi.**
   `ielts-mock` Vite orqali muhitga xos qiymatlarni bake qiladi. Bu yerda
   `apps/web/src/api/http.ts:3` — `const BASE = '/api'`, va `apps/web/src` ichida
   `import.meta.env` **umuman ishlatilmaydi**. Bundle muhitdan mustaqil, ya'ni
   bitta image ikkala muhitga yaroqli. Bu — soddalashtirish.

## 6. Fayl inventari

### O'chiriladi

| Fayl | Sabab |
|---|---|
| `Dockerfile` (root) | Supabase SPA, `npm ci`, mavjud bo'lmagan `package-lock.json` |
| `docker-compose.prod.yml` (root) | serverda `--build`, registry yo'q — ikkinchi qarama-qarshi hikoya |
| `supabase/config.toml` | allaqachon o'chirilgan (commit qilinadi); `supabase/` bo'shab qoladi |

### Qaytadan yoziladi

`.gitlab-ci.yml`, `deploy/docker-compose.prod.yml`, `deploy/docker-compose.test.yml`,
`deploy/caddy-site.example`, `deploy/README.md`, `deploy/smoke-test.sh`,
`.dockerignore`, `CLAUDE.md` (Deployment bo'limi).

### Qo'shiladi

`deploy/.env.example` — serverdagi `.env` ning kontrakti.

### O'zgartiriladi

- `apps/web/Dockerfile` — `FROM scratch AS export` o'rniga `caddy:2-alpine` runtime
- `apps/api/Dockerfile` — 44-qatordagi `COPY src/database/migrations` olib tashlanadi
- `apps/api/package.json` — `migration:run:prod` va `migration:revert:prod` qo'shiladi
- `.env.example` — `R2_ENDPOINT` va uch `TELEGRAM_*` qo'shiladi (2d.3)
- `.gitignore` — `web-dist` qatori olib tashlanadi (endi export bosqichi yo'q)

`deploy/Caddyfile.web` **o'zgarmaydi** — SPA fallback, kesh sarlavhalari va
`header`/`try_files` tartibi tuzog'i unda allaqachon to'g'ri hal qilingan.

## 7. Prod'da migration ishlatish

Uch kichik o'zgarish (2d.1 va 2d.2 ni yopadi):

**1. `apps/api/package.json` ga skript:**

```json
"migration:run:prod": "typeorm migration:run -d dist/database/data-source.js",
"migration:revert:prod": "typeorm migration:revert -d dist/database/data-source.js"
```

Skript ichida `pnpm` **yo'q** — bu muhim. Runtime image `corepack enable` qilmaydi,
lekin `node:22-alpine` bilan `npm` keladi, ya'ni image ichida
`npm run migration:run:prod` ishlaydi. `typeorm` allaqachon `dependencies` da
(devDependencies da emas), shuning uchun `pnpm deploy --prod` dan keyin ham
`node_modules/.bin/typeorm` mavjud va `npm run` uni PATH'ga qo'shadi.

**2. `apps/api/Dockerfile:44` o'chiriladi.** `nest build` `rootDir: ./src`,
`outDir: ./dist` bilan compile qiladi, ya'ni `src/database/data-source.ts` →
`dist/database/data-source.js`. `data-source.ts:8` migration'larni barrel'dan import
qiladi, `migrations/index.ts` esa **aniq statik ro'yxat** (glob emas), shuning uchun
compile qilingan `dist/database/migrations/index.js` uchtasini ham to'g'ri tartibda
ro'yxatga oladi. Xom `.ts` fayllarni ko'chirishning ma'nosi yo'q.

**3. `migrate` job `DB_APP_PASSWORD` va `DB_ADMIN_PASSWORD` ni uzatishi shart.**
`migrations/1787900000000-Extensions.ts:29-30` ularni `crm_app` / `crm_admin`
rollarini yaratish uchun o'qiydi. Ular berilmasa migration `crm_app` / `crm_admin`
default parollarini qo'yadi — prod'da bu qabul qilinmaydi.

Migration ulanishi `DATABASE_MIGRATION_URL` (superuser) — `data-source.ts:52`.
Sabab: migration'lar rol yaratadi, extension o'rnatadi va RLS yoqadi; `crm_app`
bularning hech birini qila olmaydi.

## 8. Sirlarni yetkazish: `APP_*` → `.env`

`ielts-mock` naqshi:

```sh
env | grep '^APP_' | sed 's/^APP_//' > app.env
echo "COMPOSE_PROJECT_NAME=$COMPOSE_PROJECT_NAME" >> app.env
echo "API_IMAGE=$API_IMAGE" >> app.env
echo "WEB_IMAGE=$WEB_IMAGE" >> app.env
scp app.env "$DEPLOY_USER@$DEPLOY_HOST:$DEPLOY_PATH/.env"
```

Serverdagi `.env` **har deployda ustidan yoziladi** — qo'lda tahrirlanmaydi.

**DB URL'lari CI o'zgaruvchisi sifatida saqlanmaydi.** Ular compose ichida
`${DB_APP_PASSWORD}` va hokazolardan yig'iladi, shunda parol aynan bitta joyda
yashaydi. Compose loyiha papkasidagi `.env` ni interpolyatsiya uchun avtomatik
o'qiydi, `env_file: .env` esa qolganini konteynerga uzatadi.

**Bitta o'zgaruvchi to'plami ikki muhitga qanday xizmat qiladi:** GitLab
o'zgaruvchilari **environment bo'yicha scope** qilinadi. Aynan shu sababdan har bir
job `environment: production` yoki `environment: testing` beradi — bu faqat UI uchun
emas. `APP_JWT_ACCESS_SECRET` har bir scope'da boshqa qiymatga ega bo'ladi.
`main` va `test` **protected branch** bo'lishi shart, aks holda protected
o'zgaruvchilar joblarga ko'rinmaydi.

`APP_COOKIE_SECURE=true` majburiy: `config/env.ts:110` `NODE_ENV=production` da
`COOKIE_SECURE` false bo'lsa API'ni umuman ishga tushirmaydi.

## 9. Compose fayllar

`deploy/docker-compose.prod.yml` (test versiyasi faqat alias'lari bilan farq qiladi):

```yaml
# Uchta servis bir xil log cheklovini ulashadi. Top-level `x-` kaliti compose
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
      POSTGRES_INITDB_ARGS: '--encoding=UTF8 --locale=C'
    command: [postgres, -c, timezone=UTC]
    # Port publish QILINMAYDI — 5-bo'lim, 2-band.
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
    image: ${API_IMAGE}
    restart: unless-stopped
    env_file: [.env]
    environment:
      NODE_ENV: production
      PORT: '3000'
      APP_TIMEZONE: Asia/Tashkent          # 5-bo'lim, 4-band
      DATABASE_URL: postgres://crm_app:${DB_APP_PASSWORD:?}@db:5432/crm
      DATABASE_ADMIN_URL: postgres://crm_admin:${DB_ADMIN_PASSWORD:?}@db:5432/crm
      DATABASE_MIGRATION_URL: postgres://postgres:${POSTGRES_PASSWORD:?}@db:5432/crm
    depends_on:
      db:
        condition: service_healthy
    networks:
      internal:
      caddy_net:
        aliases: [eduway-api-prod]
    logging: *logging

  web:
    image: ${WEB_IMAGE}
    restart: unless-stopped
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

`web` `internal` tarmog'iga kirmaydi — u faqat statik fayl beradi, DB ham API ham
kerak emas.

## 10. `apps/web/Dockerfile` runtime bosqichi

Hozirgi oxirgi bosqich:

```dockerfile
FROM scratch AS export
COPY --from=builder /repo/apps/web/dist /
```

o'rniga:

```dockerfile
FROM caddy:2-alpine AS runtime
COPY deploy/Caddyfile.web /etc/caddy/Caddyfile
COPY --from=builder /repo/apps/web/dist /srv
EXPOSE 80
```

`scratch` export'ni reverse_proxy qilib bo'lmaydi — `caddy_net` + alias qarori (3.2)
web'ning haqiqiy HTTP konteyner bo'lishini talab qiladi. Runtime nginx emas, Caddy:
CLAUDE.md «Caddy (not nginx) fronts everything» deydi va konfig allaqachon mavjud.

Build-arg qo'shilmaydi — 5-bo'lim, 5-band.

**Diqqat:** `Caddyfile.web` `deploy/` da turadi, ya'ni web image'ining build
konteksti repo ildizi bo'lishi shart (`docker build -f apps/web/Dockerfile .`) va
`.dockerignore` `deploy/` ni chetlab o'tmasligi kerak.

## 11. Markaziy Caddy bloki (`deploy/caddy-site.example`)

Repoda faqat hujjat sifatida turadi; serverdagi markaziy Caddyfile'ga qo'lda
ko'chiriladi. Domenlar repoda saqlanmaydi.

```
eduway.uz {
	@api path /api/* /socket.io/*
	handle @api {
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

**Nima uchun `encode` faqat `@api` ichida:** web konteyneridagi Caddy statik
javoblarni allaqachon siqadi (`Caddyfile.web` da `encode zstd gzip`), API esa
siqmaydi — NestJS'da compression middleware yo'q. `handle` bloklari o'zaro
istisno, shuning uchun statik javob ikki marta siqilmaydi.

**Nima uchun path'lar kesilmaydi:** `main.ts:32` `app.setGlobalPrefix('api')` beradi,
ya'ni API'ning o'zi `/api/...` kutadi. `handle_path` yoki `uri strip_prefix` kerak emas.

**Websocket:** Caddy `reverse_proxy` `Upgrade` sarlavhasini o'zi hal qiladi;
`/socket.io/*` uchun qo'shimcha sozlama shart emas.

**Shartlar:** ikkala domen uchun DNS A-yozuvi shu server IP'siga qaratilgan bo'lishi
kerak; markaziy Caddy konteyneri `caddy_net` da bo'lishi shart; blok qo'shilgach
`caddy reload`.

## 12. Pipeline

```
stages: [build, images, migrate, deploy, rollout]
```

Muhitlar job suffiksi bilan ajratiladi (`:test` / `:prod`), umumiy ish esa yashirin
base template'larda: `.ssh`, `.migrate_base`, `.deploy_base`, `.rollout_base`.

| Job | Stage | Rule | Ish |
|---|---|---|---|
| `build` | build | har branch + MR | `pnpm install --frozen-lockfile`, `pnpm turbo run build lint typecheck` — **bloklaydi**, `allow_failure` yo'q |
| `images` | images | `main` yoki `test` | `api` va `web` image'larini quradi va push qiladi; build-arg yo'q |
| `migrate:*` | migrate | `apps/api/src/database/migrations/**` o'zgarsa avtomatik, aks holda `when: manual` + `allow_failure: true` | `.env` render, `pull db api`, `up -d db`, `run --rm api npm run migration:run:prod` |
| `deploy:*` | deploy | `test` / `main` | `.env` render, `pull`, `up -d`, eski image tozalash |
| `rollout:*` | rollout | manual + `allow_failure: true` | `.env` ni CI o'zgaruvchilaridan qayta render qiladi, **serverdagi joriy image pinlarini saqlab** — kodni qayta deploy qilmasdan sirni almashtirish uchun |

Runner image'lari: `build` uchun **`node:22-bookworm-slim`** + corepack, `images`
uchun `docker:27` + `docker:27-dind`, SSH joblari uchun `alpine:3.20`.

Nima uchun `build` da alpine emas: repo `engines.node >= 22` talab qiladi
(`ielts-mock` node 20 ishlatadi — bu yerda yaramaydi), lekin alpine musl'ga
asoslangan va `@node-rs/argon2` platformaga xos optional dependency orqali
keladi. Dockerfile'lar `node:22-alpine` da qoladi — ular allaqachon shunday va
o'sha yerda musl build kerak. CI'ning `build` job'i esa faqat
build/lint/typecheck qiladi, ya'ni glibc variantida ortiqcha xavf yo'q.

Image teglari:

```
API_IMAGE: $CI_REGISTRY_IMAGE/api:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA
WEB_IMAGE: $CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA
```

va qo'shimcha `:$CI_COMMIT_BRANCH` tegi.

Tegda branch nomi saqlanadi: `test` `main` ga merge qilinganda SHA bir xil bo'ladi.
Bu yerda image'lar mazmunan ham bir xil (build-arg yo'q), shuning uchun bu xatolik
emas — lekin rollback va kuzatuvchanlik uchun qaysi branchdan chiqqani ko'rinib
turishi qulay.

`deploy` `needs: [images]` emas, **`dependencies: [images]`** ishlatadi: `needs`
stage tartibini chetlab o'tib deploy'ni `migrate`dan oldin ishga tushirishi mumkin
edi. `dependencies` faqat artefakt uzatishni belgilaydi, stage tartibi saqlanadi.

`.ssh` before_script `scp` dan **oldin** `mkdir -p $DEPLOY_PATH` qiladi va
deploydan oldin `docker network inspect caddy_net` bilan tarmoq borligini
tekshiradi — tarmoq yo'q bo'lsa konteyner proxy ortiga tushmaydi, ya'ni deploy
ma'nosiz. `docker` topmasa non-zero qaytaradi va job shu yerda yiqiladi.

`resource_group` har muhit uchun (`production` / `testing`) — bir vaqtda ikki deploy
bir-birining `.env` ini bosib ketmasligi uchun.

## 13. GitLab CI/CD Variables

### CI-ichki (render qilinmaydi)

| O'zgaruvchi | Namuna | Masked | Protected |
|---|---|---|---|
| `SSH_PRIVATE_KEY` | deploy kalitining to'liq mazmuni | ha | ha |
| `DEPLOY_HOST` | `203.0.113.10` | yo'q | ha |
| `DEPLOY_USER` | `deploy` | yo'q | ha |
| `DEPLOY_PORT` | `22` (ixtiyoriy) | yo'q | ha |
| `DEPLOY_PATH_PROD` | `/opt/eduway-prod` | yo'q | ha |
| `DEPLOY_PATH_TEST` | `/opt/eduway-test` | yo'q | ha |

`DEPLOY_PATH_TEST` va `DEPLOY_PATH_PROD` **boshqa-boshqa papka** bo'lishi shart.

### `APP_*` → serverdagi `.env` (prefiks kesiladi)

Har biri **environment bo'yicha scope** qilinadi (`production` / `testing`), 8-bo'limga qarang.

| GitLab o'zgaruvchisi | `.env` dagi nomi | Masked | Izoh |
|---|---|---|---|
| `APP_POSTGRES_PASSWORD` | `POSTGRES_PASSWORD` | ha | superuser |
| `APP_DB_APP_PASSWORD` | `DB_APP_PASSWORD` | ha | `crm_app` roli |
| `APP_DB_ADMIN_PASSWORD` | `DB_ADMIN_PASSWORD` | ha | `crm_admin` roli |
| `APP_JWT_ACCESS_SECRET` | `JWT_ACCESS_SECRET` | ha | ≥32 belgi |
| `APP_JWT_REFRESH_SECRET` | `JWT_REFRESH_SECRET` | ha | ≥32 belgi |
| `APP_JWT_ACCESS_TTL` | `JWT_ACCESS_TTL` | yo'q | ixtiyoriy, default `15m` |
| `APP_JWT_REFRESH_TTL` | `JWT_REFRESH_TTL` | yo'q | ixtiyoriy, default `30d` |
| `APP_ENCRYPTION_KEY` | `ENCRYPTION_KEY` | ha | aynan 64 hex belgi |
| `APP_SETUP_TOKEN` | `SETUP_TOKEN` | ha | birinchi platform admin uchun |
| `APP_COOKIE_DOMAIN` | `COOKIE_DOMAIN` | yo'q | masalan `eduway.uz` |
| `APP_COOKIE_SECURE` | `COOKIE_SECURE` | yo'q | **`true` bo'lishi shart** |
| `APP_R2_*` (6 ta) | `R2_*` | qismi | 5 tasi all-or-none (`R2_PUBLIC_BASE_URL` ixtiyoriy) |
| `APP_CF_IMAGES_*` (3 ta) | `CF_IMAGES_*` | qismi | all-or-none |
| `APP_ESKIZ_*` (3 ta) | `ESKIZ_*` | qismi | all-or-none |
| `APP_TELEGRAM_*` | `TELEGRAM_*` | qismi | ixtiyoriy |

`env.ts` integratsiya guruhlarini **all-or-none** validatsiya qiladi: yarim
to'ldirilgan to'plam API'ni ishga tushmasligiga olib keladi. Guruhni butunlay
bo'sh qoldirish — to'g'ri variant.

`APP_TIMEZONE` **bu ro'yxatda yo'q** — 5-bo'lim, 4-band.

`CI_REGISTRY*` o'zgaruvchilarini GitLab avtomatik beradi.

## 14. Rollback

`.env` dagi image pinini oldingi tegga o'zgartirish:

```bash
cd /opt/eduway-prod
grep -E '^(API_IMAGE|WEB_IMAGE)=' .env
sed -i 's|^API_IMAGE=.*|API_IMAGE=<registry>/api:main-<eski-sha>|' .env
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

**Migration'lar avtomatik qaytmaydi.** Sxemani buzuvchi migration'dan keyin rollback
qilinsa, eski kod yangi sxemaga tushadi. Kerak bo'lsa qo'lda:
`docker compose run --rm api npm run migration:revert:prod`.

Muqobil: eski yashil pipeline'ning `deploy:*` job'ini qayta ishga tushirish.

## 15. Tekshirish

```bash
pnpm install
pnpm turbo run build lint typecheck        # 15 ta task, hammasi o'tishi shart

docker build -f apps/api/Dockerfile -t eduway-api:local .
docker build -f apps/web/Dockerfile -t eduway-web:local .

# Caddy konfigi (Git Bash'da MSYS_NO_PATHCONV=1 shart)
MSYS_NO_PATHCONV=1 docker run --rm --entrypoint caddy eduway-web:local \
  validate --config /etc/caddy/Caddyfile --adapter caddyfile

docker run --rm -d -p 8080:80 --name eduway-smoke eduway-web:local
BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
docker rm -f eduway-smoke

# Compose interpolyatsiyasi. `env_file: [.env]` sababli compose fayl yonida
# HAQIQIY `.env` bo'lishi shart — u yo'q bo'lsa `config` "env file not found"
# bilan yiqiladi, ya'ni `--env-file .env.example` yolg'iz kifoya qilmaydi.
# `deploy/.env` `.gitignore` bilan qamrab olingan.
cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.prod.yml config
docker compose -f deploy/docker-compose.test.yml config
rm deploy/.env
```

`smoke-test.sh` ning tekshiruvlari saqlanadi (ildiz sahifa, SPA fallback, hashli
asset uzoq kesh, HTML `no-cache`) — faqat Supabase build-arg'lari olib tashlanadi.

Pipeline'ning o'zini push qilmasdan to'liq tekshirib bo'lmaydi. Birinchi ishga
tushirish `test` branchda bo'ladi.

## 16. Kelishilgan taxminlar

- Server `ielts-mock` bilan bir xil VPS; markaziy Caddy va tashqi `caddy_net`
  tarmog'i allaqachon mavjud.
- Prod domeni `eduway.uz`. Test domeni `test.eduway.uz` deb taxmin qilinadi —
  `caddy-site.example` da namuna sifatida, haqiqiy nom serverdagi markaziy
  Caddyfile'da beriladi va boshqa bo'lsa CI o'zgarmaydi.
- Deploy foydalanuvchisi `docker` guruhida; `main` va `test` protected branch.

---

## 17. O'zgartirish — 2026-09-01: sirlar serverda qo'lda

**Holat:** amalga oshirildi. 8- va 13-bo'limlardagi `APP_*` mexanizmi **bekor
qilindi**.

Foydalanuvchi qarori: sirlar GitLab'da umuman saqlanmaydi, serverda qo'lda
yoziladi. Ya'ni 1-bo'limda "qaytarilishi kerak" deb yozilgan `APP_*` → `.env`
render mexanizmi hech qachon ishga tushmadi.

### Nima o'zgardi

| Avval (8-bo'lim) | Endi |
|---|---|
| `env \| grep '^APP_' \| sed 's/^APP_//' > app.env` | yo'q |
| `scp app.env … :$DEPLOY_PATH/.env` — faylni **ustidan yozadi** | yo'q |
| ~15 ta `APP_*` GitLab o'zgaruvchisi, environment bo'yicha scope | yo'q |
| `.env` butunlay CI'ga tegishli | `.env` **qo'lda**, CI faqat 3 pin qatorini almashtiradi |

CI endi `.env` ni ustidan yozmaydi, balki joyida tahrirlaydi:

```sh
$SSHCMD "touch $DEPLOY_PATH/.env"
$SSHCMD "sed -i '/^COMPOSE_PROJECT_NAME=/d;/^API_IMAGE=/d;/^WEB_IMAGE=/d' $DEPLOY_PATH/.env"
$SSHCMD "printf 'COMPOSE_PROJECT_NAME=%s\nAPI_IMAGE=%s\nWEB_IMAGE=%s\n' … >> $DEPLOY_PATH/.env"
```

### Nima uchun `scp` ni ham olib tashlash SHART edi

`env | grep` qatorini yolg'iz o'chirish yetarli emas: `scp app.env → .env` joyida
qolsa, CI har deployda qo'lda yozilgan sirlarni uch qatorlik fayl bilan
almashtirib yuborardi va API `JWT_ACCESS_SECRET` topmay ishga tushmasdi. Ikkisi
bitta mexanizmning ikki yarmi.

### `rollout` ning ma'nosi o'zgardi

Avval: `.env` ni CI o'zgaruvchilaridan qayta render qilib, image pinlarini saqlab
qolardi. Endi sirlar CI'da yo'q, ya'ni render qiladigan narsa ham yo'q — `rollout`
shunchaki `docker compose up -d` qiladi. Ish tartibi: serverda `.env` ni qo'lda
tahrirlang, so'ng `rollout` ni bosing. (`restart` emas — u konteynerni qayta
yaratmaydi, ya'ni yangi env o'qilmaydi.)

### Qo'shilgan himoya

Compose faqat o'zi interpolyatsiya qiladigan qiymatlarni `:?` bilan tekshiradi.
`JWT_ACCESS_SECRET` va `ENCRYPTION_KEY` esa `env_file` orqali keladi va compose
ularni ko'rmaydi — yetishsa konteyner ko'tarilib, keyin env validatsiyasida
yiqilardi va xato CI'da emas, konteyner logida qolardi. Shu sababli `deploy` job
ko'tarishdan oldin ikkisini `grep` bilan tekshiradi; `rollout` esa `.env` ning
o'zi bor va bo'sh emasligini tekshiradi.

### Nimasi yomonlashdi

Bu ataylab qabul qilingan almashuv, lekin yozib qo'yilishi kerak:

- Sirlar endi versiyalanmaydi va markazlashtirilmagan — yangi serverga ko'chishda
  ular qo'lda ko'chiriladi (5-bo'lim, "Yangi serverga ko'chish" shuni hisobga
  olishi kerak).
- Sirni almashtirish ikki qadamli va qo'lda: SSH + rollout. Avvalgi variantda
  GitLab UI'da qiymatni o'zgartirib rollout bosish kifoya edi.
- Faqat serverga kirish huquqi bo'lgan odam sirni yangilay oladi.

Buning o'rniga olinadigan foyda: sirlar GitLab'da (va uning audit logi, MR
diff'lari, o'zgaruvchi eksporti) umuman turmaydi.

---

## 18. O'zgartirish — 2026-09-01: web konteyneri nginx'ga o'tdi

**Holat:** amalga oshirildi. 10-bo'lim va 6-bo'limning `Caddyfile.web` haqidagi
qatori **eskirgan**.

Foydalanuvchi qarori: statik bundle'ni nginx bersin.

| Avval (10-bo'lim) | Endi |
|---|---|
| `FROM caddy:2-alpine AS runtime` | `FROM nginx:alpine AS runtime` |
| `deploy/Caddyfile.web` → `/etc/caddy/Caddyfile` | `apps/web/nginx.conf` → `/etc/nginx/conf.d/default.conf` |
| bundle `/srv` da | bundle `/usr/share/nginx/html` da |
| `deploy/Caddyfile.web` mavjud | **o'chirildi** |

Konfig `deploy/` dan `apps/web/` ga ko'chdi: u aynan shu ilovaga tegishli va
`deploy/` faqat serverga yuboriladigan artefaktlar uchun qoladi.

**Chegara aniqlashtirildi:** CLAUDE.md dagi «Caddy (not nginx)» qoidasi **edge**
proxy'ga tegishli — u hamon Caddy va Caddy bo'lib qoladi, chunki host'ni boshqa
loyihalar bilan bo'lishadi. Konteyner ichidagi statik server esa tashqaridan
ko'rinmaydi, ya'ni nginx bo'lishi bu qoidani buzmaydi.

### `ielts-mock` dagi `nginx.conf` to'g'ridan-to'g'ri ko'chirilmadi

Namuna faylda ikki nuqson bor edi va ikkisi ham smoke-test'ni yiqitardi:

1. **HTML uchun `Cache-Control` yo'q.** Eski Caddy konfigi HTML'ga `no-cache`
   qo'yardi; usiz brauzerda eski bundle qolib, o'chgan asset nomlarini
   so'rayverardi. `location /` ga `add_header Cache-Control "no-cache"` qo'shildi.
2. **`expires 1y` + `add_header Cache-Control` birga.** `expires` o'zining
   `Cache-Control` ini qo'shadi, ya'ni javobda **ikkita** `Cache-Control`
   sarlavhasi paydo bo'ladi. `expires` butunlay olib tashlandi va faqat bitta
   `add_header` qoldirildi — tekshirildi: assetda aynan bitta sarlavha.

Shuningdek `gzip` yoqildi. Markaziy Caddy statik yo'lda `encode` ishlatmaydi
(11-bo'limga qarang), ya'ni siqish konteyner ichida bo'lishi shart — aks holda
bundle xom holda ketardi.

`always` bayrog'i ataylab qo'yilmadi: 404 javobga `immutable` yopishtirishning
ma'nosi yo'q. `add_header` default holda 2xx/3xx (304 ham) javoblarga
qo'llanadi, ya'ni revalidatsiya to'g'ri ishlaydi.

### Tekshirildi

`nginx -t` o'tdi; smoke-test'ning yettitasi ham o'tdi (SPA fallback, asset
`public, max-age=31536000, immutable`, HTML `no-cache`); `Accept-Encoding: gzip`
bilan `Content-Encoding: gzip` qaytdi; assetda `Cache-Control` sarlavhasi aynan bitta.

---

## 19. O'zgartirish — 2026-09-01: `nest build` hech narsa chiqarmaydigan nuqson

Deploy'ga bevosita tegishli emas, lekin shu ish davomida topildi va tuzatildi.

`packages/tsconfig/nest.json` da `incremental: true`, `apps/api/nest-cli.json` da
`deleteOutDir: true`. Ketma-ketlik quyidagicha edi:

1. `deleteOutDir` `apps/api/dist` ni o'chiradi;
2. `tsc` yonidagi `tsconfig.tsbuildinfo` ni o'qib «hammasi allaqachon emit
   qilingan» degan xulosaga keladi;
3. emit'ni butunlay o'tkazib yuboradi — **exit 0, hech qanday fayl yo'q**.

Ya'ni lokal `pnpm build` API uchun yolg'on muvaffaqiyat berardi va turbo
`no output files found for task @edu/api#build` deb ogohlantirib turardi. Docker
build'da muammo ko'rinmasdi: yangi konteynerda `tsbuildinfo` bo'lmaydi.

**Yechim** — `apps/api/tsconfig.json`:

```json
"tsBuildInfoFile": "./dist/.tsbuildinfo"
```

Incremental holat `dist` ichiga ko'chdi, ya'ni `deleteOutDir` ikkisini birga
o'chiradi va kesh o'zi tasvirlayotgan chiqish bilan hech qachon kelishmovchilikka
tushmaydi.

**Nima uchun `packages/tsconfig/nest.json` da emas:** TypeScript yo'llarni ular
**yozilgan** konfig fayliga nisbatan hal qiladi. Umumiy faylga yozilsa yo'l
`packages/tsconfig/dist/.tsbuildinfo` ga chiqib ketardi.

Tekshirildi: ketma-ket uch marta `nest build` — uchalasida ham `dist/main.js`
paydo bo'ldi, turbo ogohlantirishi yo'qoldi.
