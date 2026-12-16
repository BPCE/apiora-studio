# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

FROM node:24.22.1-alpine3.24@sha256:06d7adf3e0ef61a13f1d28682726366f97a15aa1888c934d3ecec86c33918b53 AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /workspace

RUN npm install --global pnpm@11.24.0 \
  && pnpm config set store-dir /pnpm/store

FROM base AS deps

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches ./patches
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/design-tokens/package.json ./packages/design-tokens/
COPY packages/angular-ui/package.json ./packages/angular-ui/
COPY packages/oas-diagnostics/package.json ./packages/oas-diagnostics/
COPY packages/oas-parser/package.json ./packages/oas-parser/
COPY packages/oas-check/package.json ./packages/oas-check/
COPY packages/oas-diff/package.json ./packages/oas-diff/
COPY packages/studio-spec/package.json ./packages/studio-spec/
COPY apps/frontend/package.json ./apps/frontend/

RUN --mount=type=cache,id=pnpm-frontend,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter @apiora/frontend...

FROM deps AS build

COPY version.txt ./version.txt
COPY packages/contracts ./packages/contracts
COPY packages/design-tokens ./packages/design-tokens
COPY packages/angular-ui ./packages/angular-ui
COPY packages/oas-diagnostics ./packages/oas-diagnostics
COPY packages/oas-parser ./packages/oas-parser
COPY packages/oas-check ./packages/oas-check
COPY packages/oas-diff ./packages/oas-diff
COPY packages/studio-spec ./packages/studio-spec
COPY apps/frontend ./apps/frontend

# Bake release version into the SPA (served as /version.json).
RUN node apps/frontend/scripts/write-version.mjs

RUN pnpm --filter @apiora/oas-diagnostics build \
  && pnpm --filter @apiora/oas-parser build \
  && pnpm --filter @apiora/oas-check build \
  && pnpm --filter @apiora/oas-diff build \
  && pnpm --filter @apiora/studio-spec build \
  && pnpm --filter @apiora/contracts build \
  && pnpm --filter @apiora/design-tokens build \
  && pnpm --filter @apiora/angular-ui build \
  && pnpm --filter @apiora/frontend build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim@sha256:5d8bb9437d74a600ec5dbf90c035451c724dc33eac8d3a71078f6f8612c345f6 AS runtime

ENV NGINX_VERSION=1.30.7

USER root

# The base image pins nginx in /etc/apk/world and does not retain its vendor repository.
RUN apk upgrade --no-cache \
  && apk add --no-cache --repository https://nginx.org/packages/alpine/v3.24/main nginx=${NGINX_VERSION}-r1

ENV API_UPSTREAM=backend:3000
ENV DOCS_URL=https://docs.apiora.studio
ENV NGINX_ENVSUBST_FILTER=^(API_UPSTREAM|DOCS_URL)$

COPY apps/frontend/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /workspace/apps/frontend/dist/frontend/browser /usr/share/nginx/html
COPY --from=build /workspace/apps/frontend/dist/frontend/3rdpartylicenses.txt /usr/share/nginx/html/3rdpartylicenses.txt

USER 101

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "--quiet", "--spider", "http://127.0.0.1:8080/healthz"]
