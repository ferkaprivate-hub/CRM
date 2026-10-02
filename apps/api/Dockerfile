# ── build ───────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
RUN corepack enable
WORKDIR /repo

# Manifests first so a dependency-free code change reuses the install layer.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json .npmrc ./
COPY packages/tsconfig/package.json      packages/tsconfig/
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/contracts/package.json     packages/contracts/
COPY packages/core/package.json          packages/core/
COPY packages/finance/package.json       packages/finance/
COPY apps/api/package.json               apps/api/
RUN pnpm install --frozen-lockfile --filter @edu/api... --filter "@edu/api^..."

COPY packages packages
COPY apps/api apps/api
# The shared packages are built to dist first: NestJS compiles with tsc, and
# consuming raw workspace TypeScript pulls those files under rootDir and
# corrupts the output layout.
RUN pnpm --filter @edu/contracts --filter @edu/core --filter @edu/finance build \
 && pnpm --filter @edu/api build \
 # tsconfig.json puts the incremental state in dist/ so deleteOutDir clears it
 # with the output. It is build metadata (~550K) and useless at runtime, and it
 # has to go before the runtime stage COPY — layers are additive, so deleting it
 # over there would leave it in the image anyway.
 && rm -f apps/api/dist/.tsbuildinfo \
 # --legacy because the workspace does not use injected dependencies; without
 # it pnpm 10+ refuses to deploy. The result is the same pruned production
 # install, with the @edu/* packages copied in rather than symlinked.
 && pnpm deploy --legacy --filter @edu/api --prod /app

# ── runtime ─────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runtime
RUN apk add --no-cache curl
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
# Migrations ship inside dist: src/database/migrations/index.ts is an explicit
# static list, so the compiled dist/database/migrations is already complete and
# correctly ordered. `npm run migration:run:prod` drives it through the typeorm
# binary, which is a runtime dependency — this stage has no pnpm and no ts-node.
COPY --from=builder /repo/apps/api/dist ./dist

# Never run as root: a container escape should not land on a privileged user.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "dist/main.js"]
