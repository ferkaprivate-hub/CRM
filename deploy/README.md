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

Tartib muhim — ayniqsa 5-qadam.

1. **Server tayyorgarligi.** Docker va compose o'rnatilgan bo'lsin; deploy
   foydalanuvchisi `docker` guruhida bo'lsin; 22 (yoki maxsus SSH porti), 80, 443
   portlari ochiq bo'lsin. `caddy_net` tarmog'i mavjudligini tekshiring:
   ```bash
   docker network inspect caddy_net > /dev/null && echo mavjud
   ```
   Markaziy Caddy konteyneri ham shu tarmoqda bo'lishi shart:
   ```bash
   docker ps --filter name=caddy --format '{{.Names}}\t{{.Networks}}'
   ```
2. **DNS.** Test va prod domenlari uchun A-yozuvlari shu server IP'siga qaratilsin.
   Caddy hal bo'lmaydigan nom uchun Let's Encrypt sertifikatini ololmaydi.
   Cloudflare ishlatilsa: yo DNS-only (kulrang bulut), yoki proxied (to'q sariq)
   + SSL rejimi **Full (strict)**.
3. **Markaziy Caddy.** `deploy/caddy-site.example` dagi bloklarni serverdagi
   markaziy Caddyfile'ga ko'chiring, domenlarni almashtiring, `caddy reload`.
4. **GitLab o'zgaruvchilari** (pastdagi jadvallar) va **protected branchlar**:
   GitLab → Settings → Repository → Protected branches: `main` va `test`
   protected qilinsin, aks holda Protected o'zgaruvchilar joblarga ko'rinmaydi.
5. **Migration tarixini moslashtirish** — `test` branchni push qilishdan **OLDIN**.
   Pastdagi bo'limga qarang. Buni o'tkazib yuborsangiz birinchi pipeline'da
   `migrate:test` yiqiladi va `deploy:test` umuman ishga tushmaydi.
6. **Birinchi deploy.** `test` branchni yarating va push qiling. Pipeline o'tgach
   saytni test domenida oching.
7. Tekshirib bo'lgach `main` ga merge qiling.

## Migration tarixini birinchi marta moslashtirish

Mavjud migration'lar Bolt/dashboard orqali qo'llanilgan bo'lishi mumkin, ya'ni
Supabase'dagi `supabase_migrations.schema_migrations` jadvalida qayd etilmagan.
U holda birinchi `db push` hammasini qaytadan qo'llashga urinib, `already exists`
xatosi bilan yiqiladi.

**Nima uchun push'dan oldin:** GitLab yangi branch birinchi marta push qilinganda
`changes:` qoidasini "hamma fayl o'zgargan" deb baholaydi, shuning uchun
`migrate:test` **avtomatik** ishga tushadi. U bloklovchi tarmoqda — yiqilsa
`deploy` ham bo'lmaydi.

Lokal mashinada, har bir project uchun alohida:

```bash
export SUPABASE_ACCESS_TOKEN=<token>
export SUPABASE_DB_PASSWORD=<db-parol>
npx --yes supabase@2 link --project-ref <project-ref>
npx --yes supabase@2 migration list
```

Chiqishda `Local` ustunida bor, `Remote` ustunida yo'q versiyalar ko'rinadi.
Agar ular haqiqatda allaqachon qo'llangan bo'lsa, har biri uchun:

```bash
npx --yes supabase@2 migration repair --status applied <version>
```

`migration list` da ikkala ustun mos kelgunicha takrorlang. Avval **test**,
so'ng **prod** projectida bajaring.

## GitLab CI/CD Variables

Settings → CI/CD → Variables. Jami 15 ta (`DEPLOY_PORT` ixtiyoriy).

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

### Edge function sirlari

`approve-registration` funksiyasi `SMS_API_KEY`, `SMS_PROVIDER`, `SMS_EMAIL` ni
o'qiydi; `telegram-chat` bot tokenini bazadagi `telegram_settings` jadvalidan
oladi. Bular **GitLab'da emas**, Supabase dashboard → Edge Functions → Secrets
bo'limida sozlanadi. CI faqat funksiya kodini deploy qiladi.

## Rollback

Serverga kiring va `.env` dagi image pinini oldingi tegga o'zgartiring:

```bash
cd /opt/feruz-prod
grep WEB_IMAGE .env                 # joriy pin
# GitLab → Deploy → Container Registry dan oldingi tegni oling
sed -i 's|^WEB_IMAGE=.*|WEB_IMAGE=registry.gitlab.com/<group>/<project>/web:main-<eski-sha>|' .env
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

Muqobil: eski yashil pipeline'ning `deploy:prod` job'ini qayta ishga tushiring.

Image'lar serverda bir hafta saqlanadi (`docker image prune -af --filter until=168h`),
undan eskisi o'chgan bo'lsa ham registry'dan `pull` qilinadi.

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

# Caddy konfigi to'g'riligini konteynerni ko'tarmasdan tekshirish
# (Git Bash'da MSYS_NO_PATHCONV=1 shart, aks holda /etc/... yo'li buziladi)
MSYS_NO_PATHCONV=1 docker run --rm --entrypoint caddy feruz-web:local \
  validate --config /etc/caddy/Caddyfile --adapter caddyfile

docker run --rm -d -p 8080:80 --name feruz-smoke feruz-web:local
BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
docker rm -f feruz-smoke
```
