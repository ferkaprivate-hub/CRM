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
# nginx serves the built bundle. TLS is terminated by the central Caddy on the
# host, so this listens on plain HTTP :80. The config lives next to the app it
# serves rather than in deploy/ — see apps/web/nginx.conf for the SPA fallback
# and the cache headers.
FROM nginx:alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
