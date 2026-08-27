# syntax=docker/dockerfile:1

FROM node:24.18.0-alpine3.24@sha256:a0b9bf06e4e6193cf7a0f58816cc935ff8c2a908f81e6f1a95432d679c54fbfd AS node-runtime

FROM node-runtime AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /workspace

RUN npm install --global pnpm@11.24.0 \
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
  pnpm deploy --legacy --filter @apiora/backend --prod /prod/backend

FROM alpine:3.24@sha256:28bd5fe8b56d1bd048e5babf5b10710ebe0bae67db86916198a6eec434943f8b AS runtime

ENV NODE_ENV=production
ENV PORT=3000
ENV APIORA_STORAGE_ROOT=/data
ENV HOME=/home/node

WORKDIR /app

COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node

# Git is required to cache the public ruleset repository on first startup.
RUN apk add --no-cache ca-certificates git libstdc++ \
  && addgroup --gid 1000 node \
  && adduser --disabled-password --gecos "" --home /home/node --ingroup node --uid 1000 node \
  && mkdir -p /data \
  && chown node:node /data

COPY --from=build /prod/backend/package.json ./package.json
COPY --from=build /prod/backend/node_modules ./node_modules
COPY --from=build /workspace/apps/backend/dist ./dist
COPY --from=build /workspace/apps/backend/drizzle ./drizzle
COPY version.txt ./version.txt

USER node

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=6 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/v1/health/ready').then((response) => { if (!response.ok) process.exit(1); }).catch(() => process.exit(1))"]

CMD ["node", "dist/src/main.js"]
