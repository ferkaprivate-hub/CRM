# The web app is a static bundle; this image only exists to produce it.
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

# The output is copied out to the host, where Caddy serves it.
FROM scratch AS export
COPY --from=builder /repo/apps/web/dist /
