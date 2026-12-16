# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

FROM node:24.22.3-alpine3.24@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /workspace

RUN npm install --global pnpm@11.24.0 \
  && pnpm config set store-dir /pnpm/store

FROM base AS deps

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches ./patches
COPY apps/docs/package.json ./apps/docs/

RUN --mount=type=cache,id=pnpm-docs,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter @apiora/docs...

FROM deps AS build

COPY apps/docs ./apps/docs
COPY docs ./docs

RUN pnpm --filter @apiora/docs build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim@sha256:5d8bb9437d74a600ec5dbf90c035451c724dc33eac8d3a71078f6f8612c345f6 AS runtime

ENV NGINX_VERSION=1.30.7

USER root

# Match the frontend runtime's nginx security update on the pinned base image.
RUN apk upgrade --no-cache \
  && apk add --no-cache --repository https://nginx.org/packages/alpine/v3.24/main nginx=${NGINX_VERSION}-r1

COPY apps/docs/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/docs/build /usr/share/nginx/html

USER 101

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "--quiet", "--spider", "http://127.0.0.1:8080/healthz"]
