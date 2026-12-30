# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

FROM node:24.24.0-alpine3.24@sha256:0a86784c21bbebb1d901d01fcfb06659da580c0d7e81a712d93e4fa2fb3a89f0 AS base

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

FROM cgr.dev/chainguard/wolfi-base@sha256:c9fed9cbb8ca6037d15ebc1f6d5f04fbc19be26b558e8f678396a9ada2651f32 AS runtime-packages
RUN apk add --no-cache --initdb --root /runtime \
  --keys-dir /etc/apk/keys --repositories-file /etc/apk/repositories \
  wolfi-baselayout ca-certificates-bundle nginx-mainline wget \
  && mkdir -p /runtime/etc/nginx/conf.d \
  && chown 101:101 /runtime/etc/nginx/conf.d

FROM scratch AS runtime
COPY --from=runtime-packages /runtime/ /
COPY apps/nginx-runtime.conf /etc/nginx/nginx.conf

COPY apps/docs/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/docs/build /usr/share/nginx/html

USER 101:101

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "--quiet", "--spider", "http://127.0.0.1:8080/healthz"]
