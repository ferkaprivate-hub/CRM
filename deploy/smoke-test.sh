#!/usr/bin/env bash
# Qurilgan web konteyneridagi Caddy statik serverini tekshiradi.
#
#   docker build -f apps/web/Dockerfile -t eduway-web:local .
#   docker run --rm -d -p 8080:80 --name eduway-smoke eduway-web:local
#   BASE_URL=http://localhost:8080 bash deploy/smoke-test.sh
#   docker rm -f eduway-smoke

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

# 5) Ramkaga faqat o'zimiz va Telegram Web qo'ya oladi (Telegram Mini App)
expect_header / "content-security-policy: frame-ancestors 'self' https://web.telegram.org"
expect_header /login "content-security-policy: frame-ancestors 'self' https://web.telegram.org"

printf '\n'
if [ "$fails" -gt 0 ]; then
  printf '%s ta tekshiruv yiqildi\n' "$fails"
  exit 1
fi
printf 'Barcha tekshiruvlar muvaffaqiyatli\n'
exit 0
