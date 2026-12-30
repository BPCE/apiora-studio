# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

FROM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS node-runtime

FROM node-runtime AS base

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

WORKDIR /workspace

RUN npm install --global pnpm@11.24.0 \
  && pnpm config set store-dir /pnpm/store

FROM base AS deps

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches ./patches
COPY packages/lint-storage/package.json ./packages/lint-storage/
COPY packages/lint-persistence/package.json ./packages/lint-persistence/
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/oas-diagnostics/package.json ./packages/oas-diagnostics/
COPY packages/oas-parser/package.json ./packages/oas-parser/
COPY packages/oas-spectral/package.json ./packages/oas-spectral/
COPY apps/backend/package.json ./apps/backend/
COPY apps/linter/package.json ./apps/linter/

RUN --mount=type=cache,id=pnpm-backend,target=/pnpm/store \
  pnpm install --frozen-lockfile --filter @apiora/backend... --filter @apiora/linter...

FROM deps AS workspace-build

# The deps stage already installed this filtered tree. A fresh install rejects the unused khroma patch.
ENV pnpm_config_verify_deps_before_run=false

COPY packages/lint-storage ./packages/lint-storage
COPY packages/lint-persistence ./packages/lint-persistence
COPY packages/contracts ./packages/contracts
COPY packages/oas-diagnostics ./packages/oas-diagnostics
COPY packages/oas-parser ./packages/oas-parser
COPY packages/oas-spectral ./packages/oas-spectral

RUN pnpm --filter @apiora/oas-diagnostics build \
  && pnpm --filter @apiora/oas-parser build \
  && pnpm --filter @apiora/oas-spectral build \
  && pnpm --filter @apiora/contracts build \
  && pnpm --filter @apiora/lint-storage build \
  && pnpm --filter @apiora/lint-persistence build

FROM workspace-build AS build
COPY apps/backend ./apps/backend
RUN pnpm --filter @apiora/backend build

RUN --mount=type=cache,id=pnpm-backend,target=/pnpm/store \
  pnpm deploy --filter @apiora/backend --prod /prod/backend

FROM workspace-build AS linter-build
COPY apps/linter ./apps/linter
RUN pnpm --filter @apiora/linter build

FROM build AS benchmark
COPY apps/linter ./apps/linter
COPY --from=linter-build /workspace/apps/linter/dist ./apps/linter/dist
COPY scripts/k6 ./scripts/k6

FROM linter-build AS linter-package
RUN --mount=type=cache,id=pnpm-backend,target=/pnpm/store \
  pnpm deploy --filter @apiora/linter --prod /prod/linter

# Install only runtime packages and retain the complete APK inventory.
FROM cgr.dev/chainguard/wolfi-base@sha256:c9fed9cbb8ca6037d15ebc1f6d5f04fbc19be26b558e8f678396a9ada2651f32 AS worker-packages
RUN apk add --no-cache --initdb --root /runtime \
  --keys-dir /etc/apk/keys --repositories-file /etc/apk/repositories \
  wolfi-baselayout ca-certificates-bundle libstdc++

# Git uses HTTPS for remote rulesets. Avoid pulling in LDAP and Kerberos.
FROM cgr.dev/chainguard/wolfi-base@sha256:c9fed9cbb8ca6037d15ebc1f6d5f04fbc19be26b558e8f678396a9ada2651f32 AS runtime-packages
RUN apk add --no-cache --initdb --root /runtime \
  --keys-dir /etc/apk/keys --repositories-file /etc/apk/repositories \
  wolfi-baselayout ca-certificates-bundle libstdc++ libcurl-minimal git dash-binsh \
  && echo 'node:x:1000:' >> /runtime/etc/group \
  && echo 'node:x:1000:1000:Node:/home/node:/bin/sh' >> /runtime/etc/passwd \
  && mkdir -p /runtime/home/node && chown 1000:1000 /runtime/home/node

# Keep the Node license alongside the standalone runtime binary.
FROM scratch AS node-notices
ADD --checksum=sha256:0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b https://raw.githubusercontent.com/nodejs/node/v24.24.0/LICENSE /LICENSE

FROM scratch AS linter-runtime
COPY --from=worker-packages /runtime/ /
ENV NODE_ENV=production
WORKDIR /app
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=node-notices /LICENSE /usr/local/share/licenses/node/LICENSE
COPY --from=linter-package /prod/linter ./
USER 1000:1000
ENTRYPOINT ["node", "dist/main.js"]
CMD ["--consume"]

FROM scratch AS runtime
COPY --from=runtime-packages /runtime/ /

ENV NODE_ENV=production
ENV PORT=3000
ENV HOME=/home/node

WORKDIR /app

COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=node-notices /LICENSE /usr/local/share/licenses/node/LICENSE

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
