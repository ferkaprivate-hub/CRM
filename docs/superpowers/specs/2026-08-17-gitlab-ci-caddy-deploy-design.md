# GitLab CI/CD + Caddy deploy — dizayn

**Sana:** 2026-08-17
**Holat:** tasdiqlangan, implementation plan kutilmoqda
**Namuna:** `ielts-mock` loyihasidagi `.gitlab-ci.yml` + `deploy/` naqshi

## 1. Maqsad

`feruz` (CRM) SPA'sini GitLab CI/CD orqali ikkita muhitga avtomatik deploy qilish:

- **test** muhiti — `test` branchdan
- **prod** muhiti — `main` branchdan

Reverse proxy va statik fayl serveri sifatida **Caddy** ishlatiladi, nginx emas.

## 2. Boshlang'ich holat

| Narsa | Holat |
|---|---|
| Ilova turi | Vite + React 18 + TypeScript + Tailwind SPA |
| Backend | Supabase (hosted) — repoda o'z serveri yo'q |
| Paket menejeri | npm (`package-lock.json` mavjud) |
| Skriptlar | `dev`, `build`, `lint`, `preview`, `typecheck` |
| Test freymvorki | **Yo'q** |
| Build-time env | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| Supabase artefaktlari | 17 ta migration, 2 ta edge function |
| Repoda CI/deploy | **Yo'q** — hammasi yangidan yaratiladi |
| Git remote | `https://gitlab.com/ferkaprivate-hub/CRM.git` |

Ilova sof frontend: brauzer to'g'ridan-to'g'ri Supabase'ga murojaat qiladi. Serverda hech qanday API yoki ma'lumotlar bazasi konteyneri yo'q.

## 3. Qabul qilingan qarorlar

Bular foydalanuvchi bilan kelishilgan va muhokama yopilgan:

1. **Server** — `ielts-mock` bilan bir xil VPS. Unda markaziy Caddy allaqachon ishlaydi va tashqi `caddy_net` docker tarmog'i mavjud. Bu loyiha faqat o'z konteynerini shu tarmoqqa ulaydi; markaziy Caddyfile'ga site blokini foydalanuvchi qo'lda qo'shadi.
2. **Supabase** — test va prod uchun **alohida ikkita project**.
3. **Yetkazish** — Docker image quriladi va GitLab Container Registry orqali serverga yetkaziladi (`ielts-mock` uslubi).
4. **Supabase CI** — migration ham, edge function'lar ham CI dan deploy qilinadi.

## 4. Arxitektura

```
Internet ──► markaziy Caddy (80/443, TLS, caddy_net) ──┬─► feruz-web-prod:80
                                                       └─► feruz-web-test:80

Brauzer ──► Supabase prod project   (main dan qurilgan bundle)
Brauzer ──► Supabase test project   (test dan qurilgan bundle)
```

Konteyner ichida `caddy:2-alpine` faqat statik fayllarni beradi. TLS'ni tashqi (markaziy) Caddy tugatadi, shuning uchun ichki Caddy'da `auto_https off`.

Serverda ikkita mustaqil compose stack turadi, ular `COMPOSE_PROJECT_NAME` (`feruz-prod` / `feruz-test`) va alohida `DEPLOY_PATH` bilan ajratiladi.

### Nima uchun `ielts-mock`dan soddaroq

`ielts-mock`da server `.env` fayli barcha `APP_*` CI o'zgaruvchilaridan render qilinadi, chunki u yerda API konteyneriga runtime sirlar kerak. Bu yerda **runtime sir umuman yo'q** — Supabase URL/key bundle ichiga build vaqtida kiradi. Shuning uchun serverdagi `.env` faqat ikkita qatordan iborat: `COMPOSE_PROJECT_NAME` va `WEB_IMAGE`. `APP_*` → `.env` render mexanizmi ataylab olib tashlandi (YAGNI).

## 5. Repoga qo'shiladigan fayllar

```
.gitlab-ci.yml
.dockerignore
Dockerfile
deploy/Caddyfile.web              konteyner ichidagi statik server konfigi
deploy/docker-compose.prod.yml
deploy/docker-compose.test.yml
deploy/caddy-site.example         markaziy Caddyfile uchun namuna blok
deploy/smoke-test.sh              qurilgan konteynerni tekshiruvchi skript
deploy/README.md                  runbook
docs/superpowers/specs/2026-08-17-gitlab-ci-caddy-deploy-design.md   (shu fayl)
supabase/config.toml              verify_jwt sozlamalari
```

Mavjud kodga (`src/`, `supabase/migrations/`, `supabase/functions/`) hech qanday o'zgartirish kiritilmaydi.

## 6. Dockerfile

Ikki bosqichli qurilish:

```dockerfile
# syntax=docker/dockerfile:1

# ---- Builder ----
FROM node:20-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Vite VITE_* ni build vaqtida bundle ichiga bake qiladi
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
RUN npm run build

# ---- Runtime ----
FROM caddy:2-alpine AS runtime
COPY deploy/Caddyfile.web /etc/caddy/Caddyfile
COPY --from=builder /app/dist /srv
EXPOSE 80
```

`.dockerignore` ga kamida: `node_modules`, `dist`, `.git`, `.bolt`, `docs`, `*.log`, `.env`.

## 7. `deploy/Caddyfile.web`

```
{
	auto_https off
	admin off
}

:80 {
	root * /srv
	encode zstd gzip

	# Hashli assetlar — uzoq muddatli kesh
	@assets path /assets/*
	header @assets Cache-Control "public, max-age=31536000, immutable"

	# Qolgan hamma narsa (HTML) keshlanmaydi, aks holda eski bundle qoladi
	@notAssets not path /assets/*
	header @notAssets Cache-Control "no-cache"

	# SPA fallback
	try_files {path} /index.html
	file_server
}
```

`auto_https off` — sertifikatni tashqi Caddy oladi, bu konteyner faqat HTTP :80 da xizmat qiladi.

**Nima uchun `@notAssets`, `header /index.html …` emas:** Caddy'da `header` direktivasi `try_files` dan **oldin** ishlaydi, ya'ni matcher **asl** so'rov yo'liga qaraydi. `/` yoki `/students` so'rovi natijada `index.html` ni qaytarsa ham, ularning yo'li `/index.html` emas — shuning uchun `header /index.html …` bu javoblarga umuman tegmagan bo'lardi va SPA sahifalari keshlanib qolardi. Inkor matcher bu teshikni yopadi.

## 8. Compose fayllar

`deploy/docker-compose.prod.yml`:

```yaml
services:
  web:
    image: ${WEB_IMAGE}
    restart: unless-stopped
    networks:
      caddy_net:
        aliases:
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

`deploy/docker-compose.test.yml` — bir xil, faqat alias `feruz-web-test`.

**Nima uchun network alias, `container_name` emas:** alias `COMPOSE_PROJECT_NAME` ga bog'liq emas va ikkita stack orasida nom to'qnashuvi bo'lmaydi. Markaziy Caddy uchun barqaror manzil beradi.

## 9. Markaziy Caddy bloki (serverda qo'lda)

`deploy/caddy-site.example` faylida beriladi, serverdagi markaziy Caddyfile'ga qo'lda ko'chiriladi:

```
crm.example.com {
	reverse_proxy feruz-web-prod:80
}

test.crm.example.com {
	reverse_proxy feruz-web-test:80
}
```

Haqiqiy domen nomlari repoda saqlanmaydi — ular serverdagi markaziy Caddyfile'ning bir qismi. Yuqoridagilar namuna; foydalanuvchi haqiqiy hostname'larni deploy paytida qo'yadi.

**Shartlar:** har ikki domen uchun DNS A-yozuvi shu server IP'siga qaratilgan bo'lishi kerak (Caddy hal bo'lmaydigan nom uchun sertifikat ololmaydi). Markaziy Caddy konteyneri `caddy_net` tarmog'ida bo'lishi shart. Blok qo'shilgach `caddy reload`.

## 10. Pipeline

```
stages: [build, images, migrate, functions, deploy]
```

Muhitlar stage nomi bilan emas, **job suffiksi** bilan ajratiladi (`:test` / `:prod`) — `ielts-mock` bilan bir xil uslub. Har bir job `environment: testing|production` beradi, shunda GitLab Environments sahifasida deploy tarixi ko'rinadi.

### Job'lar

| Job | Stage | Rule | Ish |
|---|---|---|---|
| `build` | build | har branch + MR | `npm ci`, `npm run build` — **bloklaydi** |
| `quality` | build | har branch + MR | `npm run typecheck`, `npm run lint` — `allow_failure: true` |
| `images` | images | `main` yoki `test` | branchga qarab Supabase URL/key tanlaydi, image quradi va push qiladi |
| `migrate:test` / `migrate:prod` | migrate | `supabase/migrations/**` o'zgarsa avtomatik, aks holda `when: manual`, `allow_failure: true` | `supabase link` + `supabase db push` |
| `functions:test` / `functions:prod` | functions | `supabase/functions/**` o'zgarsa avtomatik, aks holda manual | `supabase functions deploy` |
| `deploy:test` / `deploy:prod` | deploy | `test` / `main` | SSH: compose yuborish, `.env` yozish, `pull && up -d`, eski image tozalash |

Takroriy kodni oldini olish uchun `.ssh`, `.supabase`, `.migrate_base`, `.functions_base`, `.deploy_base` yashirin shablonlari; ustidan `:test` / `:prod` joblari `extends` qiladi va faqat `variables` + `rules` + `environment` bilan farq qiladi.

### Image teglash

```yaml
variables:
  WEB_IMAGE: $CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH-$CI_COMMIT_SHORT_SHA
```

Qo'shimcha ko'chuvchi teg: `$CI_REGISTRY_IMAGE/web:$CI_COMMIT_BRANCH`.

**`ielts-mock`dan ataylab farq:** u yerda teg faqat `:$CI_COMMIT_SHORT_SHA`. Bu bizda xato bo'lardi — `test` branch `main` ga merge qilinganda ikkala branchda **bir xil SHA** bo'ladi, lekin image'lar ichida **turli Supabase project** bake qilingan. Bir xil teg ikkinchisini ustidan yozib, test bundle'ini prodga chiqarib yuborishi mumkin edi. Shuning uchun tegga branch nomi qo'shiladi.

### Muhitga qarab env tanlash

`images` job'ining `before_script` da, `ielts-mock`dagi naqsh bilan:

```sh
if [ "$CI_COMMIT_BRANCH" = "main" ]; then
  export SUPABASE_URL="$APP_PROD_SUPABASE_URL"
  export SUPABASE_ANON_KEY="$APP_PROD_SUPABASE_ANON_KEY"
else
  export SUPABASE_URL="$APP_TEST_SUPABASE_URL"
  export SUPABASE_ANON_KEY="$APP_TEST_SUPABASE_ANON_KEY"
fi
```

So'ng `docker build --build-arg VITE_SUPABASE_URL=$SUPABASE_URL --build-arg VITE_SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY ...`.

### `build` va `quality` nima uchun ajratilgan

2026-08-17 holatiga ko'ra mavjud kod bazasida `npm run typecheck` **12 ta TS xatosi** (`src/pages/Students.tsx`, `src/pages/Teachers.tsx` — asosan `organization_id` yetishmasligi) va `npm run lint` **31 error + 14 warning** beradi. `npm run build` esa muvaffaqiyatli o'tadi (Vite `tsc` ishlatmaydi).

Agar sifat tekshiruvlari `build` job'i ichida bloklovchi bo'lsa, pipeline birinchi kunidanoq qizil bo'lib, deploy umuman ishlamas edi. Bu xatolarni tuzatish 43 ta joyda ilova kodiga tegishni talab qiladi — bu ish doirasidan tashqarida (16-bo'limga qarang).

Shuning uchun:

- **`build`** — `npm ci && npm run build`. Bloklaydi. Bundle qurilmasa deploy ham ma'nosiz.
- **`quality`** — `npm run typecheck && npm run lint`. `allow_failure: true`. Qarz GitLab UI'da sariq belgi bilan ko'rinib turadi, lekin release'ni to'xtatmaydi.

Texnik qarz tozalangach `quality` job'idan `allow_failure` olib tashlanadi va u haqiqiy darvozaga aylanadi. Bu `.gitlab-ci.yml` da izoh sifatida yozib qo'yiladi.

`build` job'i Supabase o'zgaruvchilarisiz ishlaydi. `vite build` bundan yiqilmaydi — u `import.meta.env.VITE_*` o'rniga `undefined` qo'yadi. Ikkala job ham sifat darvozasi, deploy artefakti emas — artefakt `images` job'ida qayta quriladi. Shu sababli natijalari saqlanmaydi.

### `deploy` va stage tartibi

`deploy:*` joblari `needs` emas, **`dependencies: [images]`** ishlatadi. `needs` stage tartibini buzib, `deploy` ni `migrate` dan oldin ishga tushirishi mumkin edi; `dependencies` esa faqat artefakt uzatishni belgilaydi va stage tartibi saqlanadi — migration deploy'dan oldin o'tadi.

Har bir muhit uchun `resource_group` (`resource_group: prod` / `test`) — bir vaqtda ikkita deploy bir-birining ustidan yugurmasligi uchun.

### Eski image'larni tozalash

`ielts-mock`da `docker image prune -af`. Bu yerda serverda ikkita stack borligi uchun u boshqa stack'ning rollback uchun kerak bo'lishi mumkin image'larini ham o'chiradi. Shuning uchun:

```sh
docker image prune -af --filter "until=168h"
```

Bir haftalik image'lar rollback uchun saqlanadi.

## 11. Supabase CI

### `supabase/config.toml`

```toml
project_id = "feruz-crm"

[functions.telegram-chat]
verify_jwt = false

[functions.approve-registration]
verify_jwt = true
```

`telegram-chat` Telegram webhook'ini qabul qiladi — Telegram JWT yubormaydi, shuning uchun `verify_jwt = false` majburiy. Aks holda webhook 401 qaytaradi. `approve-registration` esa ilova ichidan chaqiriladi, JWT tekshiruvi qoladi.

`project_id` — faqat lokal CLI identifikatori; haqiqiy project CI da `--project-ref` orqali tanlanadi.

### CLI ishga tushirish

Job image: `node:20-bookworm-slim`, CLI `npx --yes supabase@2` orqali. Alpine emas — `supabase` npm paketi glibc uchun qurilgan ikkilik faylni yuklab oladi. Major versiya pin qilinadi, shunda CLI'ning kutilmagan major yangilanishi pipeline'ni buzmaydi.

`migrate`:

```sh
npx supabase link --project-ref "$SUPABASE_PROJECT_REF" --password "$SUPABASE_DB_PASSWORD"
npx supabase db push --password "$SUPABASE_DB_PASSWORD"
```

`functions`:

```sh
npx supabase functions deploy --project-ref "$SUPABASE_PROJECT_REF"
```

Nomsiz `functions deploy` barcha funksiyalarni deploy qiladi va `config.toml` dagi `verify_jwt` sozlamalarini hisobga oladi.

Ikkalasi ham `SUPABASE_ACCESS_TOKEN` muhit o'zgaruvchisini talab qiladi.

### Edge function sirlari

`approve-registration` `SMS_API_KEY`, `SMS_PROVIDER`, `SMS_EMAIL` ni o'qiydi; `telegram-chat` bot tokenini bazadagi `telegram_settings` jadvalidan oladi. Bular **Supabase tomonida** (dashboard → Edge Functions → Secrets) sozlanadi, GitLab'da emas. CI faqat kodni deploy qiladi. `SUPABASE_URL` va `SUPABASE_SERVICE_ROLE_KEY` Supabase tomonidan avtomatik beriladi.

## 12. GitLab CI/CD Variables

Prefiks bilan ajratish (`ielts-mock` uslubi), GitLab "environment scope" o'rniga — bir xil ish uslubi saqlanishi uchun.

**CI-ichki:**

| O'zgaruvchi | Izoh |
|---|---|
| `SSH_PRIVATE_KEY` | deploy kaliti, Masked + Protected |
| `DEPLOY_HOST` | server IP yoki hostname |
| `DEPLOY_USER` | `docker` guruhidagi foydalanuvchi |
| `DEPLOY_PORT` | ixtiyoriy, default `22` |
| `DEPLOY_PATH_PROD` | masalan `/opt/feruz-prod` |
| `DEPLOY_PATH_TEST` | masalan `/opt/feruz-test` — **prod bilan bir xil bo'lmasligi shart** |

Server SSH host kaliti deploy paytida `ssh-keyscan` bilan olinadi.

**Frontend (build-time):** `APP_PROD_SUPABASE_URL`, `APP_PROD_SUPABASE_ANON_KEY`, `APP_TEST_SUPABASE_URL`, `APP_TEST_SUPABASE_ANON_KEY`

**Supabase CLI:** `SUPABASE_ACCESS_TOKEN` (bitta, akkaunt darajasida), `SUPABASE_PROD_PROJECT_REF`, `SUPABASE_TEST_PROJECT_REF`, `SUPABASE_PROD_DB_PASSWORD`, `SUPABASE_TEST_DB_PASSWORD`

**Maxfiylik:** `SSH_PRIVATE_KEY`, `SUPABASE_ACCESS_TOKEN` va DB parollar — Masked + Protected. Supabase anon key maxfiy emas (u baribir bundle ichida ochiq turadi), lekin uni ham Protected qilish zarar qilmaydi.

`CI_REGISTRY`, `CI_REGISTRY_USER`, `CI_REGISTRY_PASSWORD`, `CI_REGISTRY_IMAGE` — GitLab avtomatik beradi.

Protected o'zgaruvchilar ishlashi uchun `main` va `test` branchlari GitLab'da **protected** qilinishi kerak.

## 13. Xatarlar

### Migration tarixi mos kelmasligi (eng yuqori xatar)

Mavjud 17 ta migration Bolt/dashboard orqali qo'llanilgan bo'lsa, Supabase'dagi `supabase_migrations.schema_migrations` jadvalida ular qayd etilmagan bo'lishi mumkin. U holda birinchi `db push` hammasini qaytadan qo'llashga urinadi va `already exists` xatosi bilan yiqiladi.

**Yumshatish:** birinchi ishga tushirishda `migrate` joblari qo'lda ishga tushiriladi. Avval `npx --yes supabase@2 migration list` bilan lokal va remote holat solishtiriladi; allaqachon qo'llangan versiyalar uchun `npx --yes supabase@2 migration repair --status applied <version>`. Bu qadam `deploy/README.md` runbook'iga yoziladi.

### `allow_failure` semantikasi

`migrate:*` va `functions:*` joblarining ikkita rule tarmog'i turlicha ishlaydi:

- **Avtomatik tarmoq** (tegishli fayllar o'zgargan) — `allow_failure` **yo'q**. Migration yiqilsa, `deploy` ishga tushmaydi. Bu ataylab: yangi frontend eski sxema ustida ishga tushib, ilovani buzmasligi kerak.
- **Manual tarmoq** (fayl o'zgarmagan, tugma sifatida turadi) — `allow_failure: true`, aks holda bosilmagan manual job pipeline'ni bloklab qo'yadi.

### Boshqa xatarlar

| Xatar | Yumshatish |
|---|---|
| `caddy_net` tarmog'i serverda yo'q | deploy skriptida `docker network inspect caddy_net` bilan oldindan tekshirish, aniq xato xabari bilan yiqilish |
| Markaziy Caddy blok qo'shilmagan | birinchi deploy'dan keyin sayt 404 beradi; runbook'da birinchi qadam sifatida yozilgan |
| Test va prod bitta serverda aralashib ketishi | alohida `COMPOSE_PROJECT_NAME`, alohida `DEPLOY_PATH`, alohida network alias |
| Prodga tasodifan test bundle chiqishi | image teglariga branch nomi kiritilgan (10-bo'limga qarang) |
| Eski `index.html` keshda qolishi | `Cache-Control: no-cache` faqat `index.html` uchun; assetlar hashli |

## 14. Tekshirish rejasi

Repoda test freymvorki yo'q, shuning uchun tasdiqlash qo'lda va bosqichma-bosqich:

1. **Lokal build:** `npm ci && npm run build` — xatosiz o'tishi (tekshirildi: o'tadi). `typecheck` va `lint` hozircha yiqiladi va bu kutilgan holat (10-bo'limga qarang).
2. **Lokal image:** `docker build --build-arg VITE_SUPABASE_URL=... --build-arg VITE_SUPABASE_ANON_KEY=... -t feruz-web:local .` so'ng `docker run --rm -d -p 8080:80 feruz-web:local`. Tekshiruvlar `deploy/smoke-test.sh` skriptiga yoziladi va u repoda saqlanadi:
   - `GET /` → 200 va javobda `<div id="root">`;
   - `GET /students` → 200 va javobda `<div id="root">` (SPA fallback);
   - `/assets/*.js` javobida `Cache-Control: public, max-age=31536000, immutable`;
   - `/` va `/students` javobida `Cache-Control: no-cache`.
3. **YAML sintaksisi:** GitLab CI Lint (`/-/ci/lint`) yoki `glab ci lint`.
4. **Uchidan-uchiga test muhitida:** `test` branch yaratiladi va push qilinadi; `build → images → deploy:test` to'liq o'tishi; sayt test domenida ochilishi va test Supabase projectiga ulanayotgani (DevTools → Network) tasdiqlanishi.
5. **Supabase joblari:** `migrate:test` qo'lda ishga tushiriladi (avval 13-bo'limdagi `migration list` tekshiruvi bilan), so'ng `functions:test`. Telegram webhook 401 bermasligi tekshiriladi.
6. **Faqat shundan keyin** `main` ga merge qilinadi va prod pipeline kuzatiladi.
7. **Rollback mashqi:** serverdagi `.env` da `WEB_IMAGE` ni oldingi `:branch-SHA` tegiga o'zgartirib `docker compose up -d` — eski versiya qaytishi tasdiqlanadi.

## 15. Runbook (`deploy/README.md` mazmuni)

Hujjatda quyidagilar yoziladi: odatiy release oqimi; birinchi marta o'rnatish (markaziy Caddy bloki, DNS, `caddy_net`, DEPLOY_PATH papkalari); migration tarixini birinchi marta moslashtirish; rollback; yangi domen qo'shish; barcha CI o'zgaruvchilar ro'yxati.

## 16. Ushbu ishga kirmaydigan narsalar

- **Mavjud typecheck/lint xatolarini tuzatish** (12 TS + 31 eslint error). Ular `quality` job'ida ko'rinib turadi, lekin tuzatish 43 ta joyda ilova kodiga tegishni talab qiladi — alohida ish sifatida rejalashtirilishi kerak.
- Avtomatlashtirilgan testlar yozish yoki test freymvorki qo'shish (repoda yo'q; alohida ish).
- Markaziy Caddy konfiguratsiyasini CI dan boshqarish — u serverda qo'lda boshqarilishida qoladi.
- Monitoring, alert, uptime tekshiruvi.
- Preview/review app'lar (har MR uchun alohida muhit).
- Mavjud ilova kodiga har qanday o'zgartirish.
