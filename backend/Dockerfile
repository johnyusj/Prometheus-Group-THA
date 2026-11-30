# syntax=docker/dockerfile:1

# ---- Base: shared Node runtime (current Active LTS) ----
FROM node:26-alpine AS base
WORKDIR /app

# ---- Build: install all deps and compile TypeScript ----
FROM base AS build
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---- Prod deps: runtime dependencies only ----
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts

# ---- Runtime: minimal, non-root image ----
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3000
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
# Used by `docker run`/compose; Kubernetes uses its own probes instead.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Run node directly (not via npm) so SIGTERM reaches the app's graceful-shutdown handler.
CMD ["node", "dist/server.js"]
