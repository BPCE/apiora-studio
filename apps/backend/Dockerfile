# syntax=docker/dockerfile:1

FROM node:24.15.0-trixie-slim AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /workspace

RUN npm install --global pnpm@9.15.9 \
  && pnpm config set store-dir /pnpm/store

FROM base AS deps

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/oas-diagnostics/package.json ./packages/oas-diagnostics/
COPY packages/oas-parser/package.json ./packages/oas-parser/
COPY packages/oas-spectral/package.json ./packages/oas-spectral/
COPY apps/backend/package.json ./apps/backend/

RUN --mount=type=cache,id=pnpm-backend,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter @apiora/backend...

FROM deps AS build

COPY packages/contracts ./packages/contracts
COPY packages/oas-diagnostics ./packages/oas-diagnostics
COPY packages/oas-parser ./packages/oas-parser
COPY packages/oas-spectral ./packages/oas-spectral
COPY apps/backend ./apps/backend

RUN pnpm --filter @apiora/oas-diagnostics build \
  && pnpm --filter @apiora/oas-parser build \
  && pnpm --filter @apiora/oas-spectral build \
  && pnpm --filter @apiora/contracts build \
  && pnpm --filter @apiora/backend build

RUN --mount=type=cache,id=pnpm-backend,target=/pnpm/store \
  pnpm deploy --filter @apiora/backend --prod /prod/backend

FROM node:24.15.0-trixie-slim AS runtime

ENV NODE_ENV=production
ENV PORT=3000
ENV APIORA_STORAGE_ROOT=/data

WORKDIR /app

# Git is required to cache the public ruleset repository on first startup.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /data \
  && chown node:node /data

COPY --from=build --chown=node:node /prod/backend/package.json ./package.json
COPY --from=build --chown=node:node /prod/backend/node_modules ./node_modules
COPY --from=build --chown=node:node /workspace/apps/backend/dist ./dist
COPY --from=build --chown=node:node /workspace/apps/backend/drizzle ./drizzle

USER node

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=6 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/v1/health/ready').then((response) => { if (!response.ok) process.exit(1); }).catch(() => process.exit(1))"]

CMD ["node", "dist/src/main.js"]
