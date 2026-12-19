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
5. **Sirlar.** Har bir muhit papkasida `.env` ni **qo'lda** yozing —
   "Sirlar" bo'limiga qarang. Bu qadamni o'tkazib yuborsangiz birinchi deploy
   ataylab yiqiladi (`.env topilmadi`), chunki sirlarsiz konteyner
   ko'tarilmasligi kerak.
6. **Birinchi deploy.** `test` ga push qiling. `migrate:test` yangi bazada uchala
   migration'ni qo'llaydi va `crm_app` / `crm_admin` rollarini yaratadi.
7. **Birinchi platform admin.** `SETUP_TOKEN` bilan `POST /auth/setup`.
8. Tekshirib bo'lgach `main` ga merge qiling. Prod papkasida ham 5-qadamni
   takrorlashni unutmang — test va prod `.env` fayllari alohida.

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

Sirlar GitLab'da **saqlanmaydi** — pastdagi "Sirlar" bo'limiga qarang.

`CI_REGISTRY*` o'zgaruvchilarini GitLab avtomatik beradi.

## Sirlar — serverda qo'lda

Serverdagi `$DEPLOY_PATH/.env` **qo'lda** yoziladi. CI unga tegmaydi; u faqat
uchta pin qatorini (`COMPOSE_PROJECT_NAME`, `API_IMAGE`, `WEB_IMAGE`) har deployda
almashtiradi — eskisini `sed` bilan o'chirib, yangisini oxiriga qo'shadi. Qolgan
hamma qator o'z joyida qoladi.

To'liq ro'yxat va izohlar: `deploy/.env.example`.

### Birinchi marta

Har bir muhit uchun alohida (`/opt/eduway-prod` va `/opt/eduway-test`), **birinchi
deploydan oldin**:

```bash
scp deploy/.env.example deploy@<server>:/opt/eduway-prod/.env
ssh deploy@<server>
chmod 600 /opt/eduway-prod/.env
nano /opt/eduway-prod/.env          # change-me larni almashtiring

# Sir generatsiya qilish:
openssl rand -base64 48             # JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
openssl rand -hex 32                # ENCRYPTION_KEY — aynan 64 hex belgi
```

Majburiylari: `POSTGRES_PASSWORD`, `DB_APP_PASSWORD`, `DB_ADMIN_PASSWORD`,
`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, `COOKIE_SECURE=true`.

`COOKIE_SECURE` `true` bo'lmasa API prod'da umuman ishga tushmaydi
(`apps/api/src/config/env.ts:110`).

R2, Cloudflare Images va Eskiz guruhlari **all-or-none**: yarim to'ldirilgan guruh
API'ni ishga tushmasligiga olib keladi. Guruhni butunlay bo'sh qoldirish — to'g'ri
variant.

`APP_TIMEZONE` `.env` ga **yozilmaydi** — u compose'ning `environment` blokida.

**Kirish cookie'lari har muhitda alohida** (egasining qarori, 2026-12-09). Prod
`.env` dagi `COOKIE_DOMAIN=eduway.uz` bilan oddiy nomlarni (`access_token`,
`refresh_token`, `csrf_token`) ishlatadi. Test esa `docker-compose.test.yml` ning
`environment` blokida `COOKIE_DOMAIN: ''` (faqat test.eduway.uz) va
`COOKIE_NAME_PREFIX: test_` (`test_access_token`, `test_refresh_token`) oladi —
bular test serveridagi `.env` ni bosib o'tadi. Ilgari test ham `Domain=eduway.uz`
va o'sha nomlar bilan yozardi, shuning uchun ikkalasiga kirgan brauzerda bitta
sessiya bo'lib, biriga kirish yoki undan chiqish ikkinchisini o'chirib yuborardi.
Prod faylga bu ikki qatorni qo'shmang: prod'dagi hamma qayta kirishga majbur
bo'ladi.

### Nima uchun deploy job tekshiradi

`deploy` job ko'tarishdan oldin `.env` da `JWT_ACCESS_SECRET` va
`ENCRYPTION_KEY` borligini tekshiradi va topmasa **yiqiladi**. Sabab: compose
faqat o'zi interpolyatsiya qiladigan qiymatlarni (`${POSTGRES_PASSWORD:?}` va
hokazo) tekshira oladi; qolgan sirlar `env_file` orqali konteynerga kiradi va
compose ularni ko'rmaydi. Tekshiruv bo'lmasa konteyner ko'tarilib, keyin env
validatsiyasida yiqilar edi — xato esa CI'da emas, konteyner logida qolardi.

## Sirni almashtirish (kodni qayta deploy qilmasdan)

1. Serverda `.env` ni tahrirlang:
   ```bash
   ssh deploy@<server>
   nano /opt/eduway-prod/.env
   ```
2. GitLab'da `rollout:prod` (yoki `rollout:test`) job'ini qo'lda bosing.

`rollout` faqat `docker compose up -d` qiladi: konteynerlar yangi qiymatlar bilan
qayta yaratiladi, kod va image pinlari o'zgarmaydi.

`docker compose restart` **emas** — u konteynerni qayta yaratmaydi, ya'ni yangi
env o'qilmaydi va o'zgarish hech qanday ta'sir ko'rsatmaydi.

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

## Telegram botlar

Botlarni faqat sayt egasi (owner) boshqaradi: Admin panel → *Telegram botlar*.
Bot bir marta, @BotFather bergan tokeni bilan qo'shiladi, keyin nima uchun
kerakligi kalitlar bilan yoqiladi: qo'llab-quvvatlash chati, yangi lidlar,
qarzdorlar, davomat, Mini App. Har bir funksiya bir vaqtda faqat bitta botda
ishlaydi; boshqa botda yoqilsa, o'shanga o'tadi (sahifa avval ogohlantiradi).
Test va prod bazalari alohida, shuning uchun har bir saytda faqat o'z botlari
ko'rinadi.

- `TelegramBotFunctions1791600000000` migratsiyasi eski kataklardagi tokenlarni
  botlarga ko'chiradi. Tokenlarni solishtirish uchun ularni xotirada ochadi, ya'ni
  migrate bosqichida API'ning o'z `ENCRYPTION_KEY` i bo'lishi shart (serverdagi
  `.env` da bor). Kalit noto'g'ri bo'lsa migratsiya bekor bo'ladi va eski versiya
  ishlashda davom etadi. Telegram'ga hech qanday so'rov yuborilmaydi.
- `TELEGRAM_BOT_TOKEN` va `TELEGRAM_GROUP_CHAT_ID` faqat zaxira: egasi sahifada
  chat yoki lidlarni biror marta o'zgartirmaguncha ishlatiladi. Qo'llab-quvvatlash
  guruhi superguruhga aylansa, Telegram unga yangi ID beradi: sayt uni bazaga o'zi
  saqlaydi va `TELEGRAM_GROUP_CHAT_ID` shundan keyin o'qilmaydi.
- Mijozlarga javob faqat shu guruhdan qabul qilinadi. Guruh belgilanmagan bo'lsa,
  hech qayerdan javob berib bo'lmaydi.
- Bot xabarlarini faqat bitta saytga yetkazadi. Bot boshqa saytga ulangan bo'lsa,
  sahifa qaysi sayt ekanini yozadi va so'ramasdan uni tortib olmaydi.

## Telegram Mini App (har muhitga o'z boti)

Sayt Telegram ichida bot menyusidagi "EduWay" tugmasi orqali ochiladi. Serverda
hech narsa sozlanmaydi: `.env`, compose va Caddy o'zgarmaydi. Har bir muhit
(test va prod) uchun **alohida bot** kerak:

1. @BotFather → `/newbot` → bot nomi va `username` (masalan `EduWayTestBot`).
   BotFather bergan tokenni nusxalang.
2. Shu muhitning saytiga (test.eduway.uz yoki eduway.uz) egasi (owner) sifatida
   kiring → Admin panel → *Telegram botlar* → *Bot qo'shish* → tokenni qo'ying →
   *Botni ulash* (server `getMe` bilan tekshiradi). Keyin bot kartasida **Mini
   App** kalitini yoqing: webhook shu saytga ulanadi va bot menyusi tugmasi
   `https://<sayt>/login` ga qaratiladi.
3. Kartada "Menyu tugmasi https://<sayt>/login ni ochadi" yozuvi chiqadi.
   *Sinab ko'rish* tugmasi botni va tugmani tekshiradi.

Mini App uchun bitta botni ikkala muhitda yoqmang: botning menyu tugmasi va
webhook'i bittadan, oxirgi yoqqan sayt ularni o'ziga oladi (avval so'raydi). Telegram Web (web.telegram.org) qo'llab-quvvatlanmaydi — u yerda
"Brauzerda ochish" eslatmasi chiqadi.

## Davomat intizomi (faqat o'quv markazlari)

Eslatmalar, soat 21:00 dagi qulf, ota-onalarga jadval rasmi va direktorga
o'tkazib yuborilgan darslar ro'yxati. Serverda hech narsa sozlanmaydi: `.env`,
compose va Caddy o'zgarmaydi; `AttendanceDiscipline1791500000000` migratsiyasi
odatdagi migrate bosqichida ishlaydi.

- **Jadval rasmi API ichida, brauzersiz chiziladi**: `@napi-rs/canvas` (Alpine/musl
  uchun tayyor binar, `pnpm install` o'zi tanlaydi) va repodagi Noto Sans shrifti
  (`apps/api/src/assets/fonts`, build paytida `dist/assets` ga ko'chadi). Image'ga
  `apk` paket yoki tizim shrifti qo'shish shart emas.
- **Xabarlarni *Davomat* funksiyasi yoqilgan bot yuboradi** (Admin panel →
  *Telegram botlar*). Odatda bu qarzdorlar boti, lekin boshqa bot ham bo'lishi
  mumkin: unda o'qituvchi va direktorlar yangi botni bir marta ochib, Start
  bosishi kerak (profil oynasida tugmasi bor), botni esa ota-onalar guruhlariga
  qo'shish kerak. Funksiya o'chiq bo'lsa eslatmalar faqat EduWay
  bildirishnomalariga keladi, Telegram'ga hech narsa ketmaydi. Xabardagi
  "Open EduWay" tugmasi shu saytda Mini App yoqilgan bo'lsagina chiqadi.
- Test va prod bitta @eduwayerpbot'ni ulashgani uchun o'qituvchi yuborgan ulanish
  kodi faqat botning webhook'i turgan serverda ishlaydi (kartadagi "Xabarlar shu
  saytga keladi").
- Vaqtlar (20:30, 21:00) `APP_TIMEZONE` bo'yicha, hamma markaz uchun bir xil.
  `ATTENDANCE_TICK_MS` (standart 60000 ms) va `PAYMENT_STOPS_TICK_MS` (to'lovi
  kechikkan o'quvchilarni to'xtatish, standart 300000 ms) ixtiyoriy. `DEV_CLOCK_FILE` faqat lokal
  tekshiruv uchun: production'da u bo'lsa API ishga tushmaydi.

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

# Konteyner ichidagi nginx konfigi
docker run --rm eduway-web:local nginx -t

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
