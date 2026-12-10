# syntax=docker/dockerfile:1

# Multi-stage build: compile with full deps, then ship a slim runtime image that
# runs as the non-root `node` user with production dependencies only.

# ---- install all deps (for building) ----
FROM node:24-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci

# ---- build TypeScript -> dist/ ----
FROM node:24-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY . .
RUN npm run build

# ---- production dependencies only ----
FROM node:24-slim AS prod-deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

# ---- runtime ----
FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
# The official node image already provides an unprivileged `node` user.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 4000
# migration:run:prod applies pending migrations (idempotent), then the API
# starts. Suitable for this learning stack; a production setup would run
# migrations as a separate, gated step.
CMD ["sh", "-c", "npm run migration:run:prod && node dist/main.js"]
