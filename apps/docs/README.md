# @apiora/docs

Docusaurus site for the monorepo markdown under [`../../docs`](../../docs).

## Commands

From the repository root:

```bash
pnpm docs:dev
pnpm docs:build
pnpm docs:serve
```

From this folder:

```bash
pnpm start    # http://localhost:3001
pnpm build
pnpm serve
```

## Content source

The site reads **`docs/`** directly (`docusaurus.config.ts` → `path: '../../docs'`). Edit markdown there; no duplicate copy in `apps/docs/`.

## Landing link

`@apiora/frontend` loads `/config.json` at runtime. Local `ng serve` falls back to `http://localhost:3001`. Docker sets `DOCS_URL` (default `https://docs.apiora.studio`).

## Docker image

Build from the repository root, using the same pinned Node/pnpm and unprivileged Nginx runtime conventions as the other application images:

```bash
docker build -f apps/docs/Dockerfile -t apiora-docs:local .
docker run --rm --init --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  --tmpfs /tmp:rw,noexec,nosuid,size=8m,uid=101,gid=101 \
  -p 127.0.0.1:3001:8080 apiora-docs:local
```

Open `http://localhost:3001`. The image serves the production Docusaurus output, with `/healthz` for container health checks. Direct document routes work on reload; unknown routes return the generated 404 page with HTTP status 404. Only static site files are copied into the runtime image, which runs as UID 101 and needs no API, database or object-store connection.

`Dockerfile.dockerignore` is specific to this build: the root ignore file excludes `docs/` and `apps/docs/` for the other images. Dependencies are installed only for the documentation app with the frozen workspace lockfile; no other application is built.

The site remains configured for `https://docs.apiora.studio` in `docusaurus.config.ts`. When hosting it elsewhere, update the site's public URL/base path for canonical links and the sitemap, and set the frontend's `DOCS_URL` to the URL users can reach.

The release pipeline builds, scans and publishes `ghcr.io/bpce/apiora-studio-docs` alongside the other application images. It uses the same release tags and immutable digests, publishes container and npm production-dependency SBOMs, checks production licenses, and includes both inventories in scheduled release security scans.

The runtime contains nginx and compiled static assets. The separate npm inventory covers the production dependencies used to build those assets, including client libraries. Both inventories are attached to the release and verified by checksum, just like backend, frontend and linter.

Local search uses English, matching the site's configured locale. The workspace removes the unused `lunr-languages` dependency and rejects other search languages explicitly; enabling another language requires reviewing its dependency licenses. Upstream license files remain distributed with their packages. `caniuse-lite`'s CC-BY-4.0 data license is classified as an attribution notice in the shared license policy.
