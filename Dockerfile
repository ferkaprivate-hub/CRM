# syntax=docker/dockerfile:1

# ---- Builder: Vite bundle ----
FROM node:20-bookworm-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Vite VITE_* qiymatlarini build vaqtida bundle ICHIGA bake qiladi.
# Shu sababli test va prod uchun alohida image kerak.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY

RUN npm run build

# ---- Runtime: Caddy statik server (nginx EMAS) ----
FROM caddy:2-alpine AS runtime
COPY deploy/Caddyfile.web /etc/caddy/Caddyfile
COPY --from=builder /app/dist /srv
EXPOSE 80
