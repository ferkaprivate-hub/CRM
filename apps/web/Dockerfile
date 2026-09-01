# The web app is a static bundle, served by Caddy on :80.
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /repo

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json .npmrc ./
COPY packages/tsconfig/package.json      packages/tsconfig/
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/contracts/package.json     packages/contracts/
COPY packages/core/package.json          packages/core/
COPY packages/finance/package.json       packages/finance/
COPY apps/web/package.json               apps/web/
RUN pnpm install --frozen-lockfile

COPY packages packages
COPY apps/web apps/web
RUN pnpm --filter @edu/contracts --filter @edu/core --filter @edu/finance build \
 && pnpm --filter @edu/web build

# ── runtime ─────────────────────────────────────────────────────────────────
# Caddy, not nginx: the whole deployment is Caddy-fronted and this config
# already exists. TLS is terminated by the central Caddy on the host, so this
# one serves plain HTTP on :80 — see deploy/Caddyfile.web for the SPA fallback
# and the header/try_files ordering trap it works around.
FROM caddy:2-alpine AS runtime
COPY deploy/Caddyfile.web /etc/caddy/Caddyfile
COPY --from=builder /repo/apps/web/dist /srv
EXPOSE 80
