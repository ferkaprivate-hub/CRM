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

SSH host kaliti deploy paytida `ssh-keyscan` bilan olinadi, oldindan kiritish
shart emas.

### `APP_*` → serverdagi `.env`

Deploy job `env | grep '^APP_' | sed 's/^APP_//'` bilan render qiladi, ya'ni
`APP_JWT_ACCESS_SECRET` serverga `JWT_ACCESS_SECRET` bo'lib tushadi.
To'liq ro'yxat va izohlar: `deploy/.env.example`.

**Har birini environment bo'yicha scope qiling** (`production` / `testing`) — shu
tarzda bitta nom ikki muhitda turli qiymatga ega bo'ladi. Aynan shuning uchun har
bir job `environment:` beradi; bu faqat UI uchun emas.

Majburiylari: `APP_POSTGRES_PASSWORD`, `APP_DB_APP_PASSWORD`,
`APP_DB_ADMIN_PASSWORD`, `APP_JWT_ACCESS_SECRET`, `APP_JWT_REFRESH_SECRET`,
`APP_ENCRYPTION_KEY` (aynan 64 hex), `APP_COOKIE_SECURE=true`.

`APP_COOKIE_SECURE` `true` bo'lmasa API prod'da umuman ishga tushmaydi
(`apps/api/src/config/env.ts:110`).

`APP_TIMEZONE` **kiritilmaydi** — u compose'ning `environment` blokida turadi.
`sed 's/^APP_//'` uni `TIMEZONE` ga aylantirib yuborardi.

R2, Cloudflare Images va Eskiz guruhlari **all-or-none**: yarim to'ldirilgan guruh
API'ni ishga tushmasligiga olib keladi. Guruhni butunlay bo'sh qoldirish — to'g'ri
variant.

`CI_REGISTRY*` o'zgaruvchilarini GitLab avtomatik beradi.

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

Image'lar serverda bir hafta saqlanadi (`docker image prune -f --filter until=168h`
— dangling-only, chunki host boshqa loyihalarni ham xizmat qiladi). Undan eskisi
o'chgan bo'lsa ham registry'dan `pull` qilinadi.

## Serverdagi `.env`

**Qo'lda tahrirlamang.** U har `deploy` va har `rollout` da CI tomonidan ustidan
yoziladi. O'zgartirish kerak bo'lsa GitLab o'zgaruvchisini yangilab, `rollout` ni
bosing.

## Yangi domen qo'shish yoki o'zgartirish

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

# Konteyner ichidagi Caddy konfigi (Git Bash'da MSYS_NO_PATHCONV=1 shart,
# aks holda /etc/... yo'li Windows yo'liga aylanib buziladi)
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

# Migration runner'ni image ichida sinash.
# `host.docker.internal:5433` ISHLATMANG: ba'zi mashinalarda hostning o'z
# Postgres'i shu portni soyalab qo'yadi va `28P01` xatosi chiqadi. Compose
# tarmog'iga ulanib servis nomi bilan borish prod bilan bir xil yo'l.
pnpm db:reset
docker run --rm --network feruz_default \
  -e DATABASE_MIGRATION_URL=postgres://postgres:postgres@db:5432/crm \
  -e DB_APP_PASSWORD=crm_app -e DB_ADMIN_PASSWORD=crm_admin \
  eduway-api:local npm run migration:run:prod

# Rollar yaratilganini tekshirish (ikkalasi ham bypassrls BO'LMASLIGI kerak)
pnpm db:psql -c "select rolname, rolsuper, rolbypassrls from pg_roles where rolname like 'crm_%'"
```
