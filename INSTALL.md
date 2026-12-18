# Installation and operations

Start from the root **[README](./README.md)** for an installation using published Docker images. This page covers deployment operations, source development, storage and corporate network settings.

All commands run from the **repository root**.

## Published images

Use `compose.yaml` with `compose.images.yaml`, as shown in the root README. The
second file selects GHCR images and adds the static docs service. Always start
with `--no-build`; `pnpm docker:up` is the separate **source-build** path.

- Use one published release version for backend, frontend, linter and docs.
- The image pipeline currently publishes `linux/amd64`; ARM hosts require
  compatible emulation. Native ARM images are not published by that workflow.
- `APIORA_IMAGE_REGISTRY` selects a registry namespace such as an internal mirror;
  mirror all four application images with the same version tags. PostgreSQL and
  SeaweedFS retain the base Compose references and must also be reachable or mirrored.
- `DOCS_PORT` changes the docs host port. Set `DOCS_URL` to the URL users' browsers
  can reach, including the new port or public hostname.
- PostgreSQL and S3 data persist in named volumes. `compose down` preserves them;
  `compose down --volumes` deletes them.

For an upgrade, back up PostgreSQL and S3, review the target release notes, update
`APIORA_VERSION`, run `compose pull`, and derive `APIORA_LINTER_ENGINE_ID` again
from the selected worker image. Stop the old API and worker before applying the
new migration job so old code does not continue using a changing schema:

```bash
compose stop backend linter
compose up --detach --no-build --wait
```

A previous image version is not a database rollback. Restore compatible backups
when a migration is not backward compatible. Environment files and public URLs
remain deployment-specific.

### Recover a release that is still a draft

A successful validation run can leave a draft unpublished if its publication
jobs were skipped. Once the release workflow fix is merged, maintainers can
resume the **current version on main**, provided its draft has no assets:

```bash
gh workflow run release.yml --ref main -f resume_tag=vX.Y.Z
```

Replace `vX.Y.Z` with the actual current draft tag. This dispatch validates the
original release commit, rebuilds/scans its images, uploads SBOMs and publishes
version tags only after the required checks pass. For a draft with partially
uploaded assets, rerun only failed jobs from its original run instead. Older
unpublished drafts are not supported by the current-version recovery path. Recovery
uses the original release commit, so fixes made later on main are not included.
If that commit fails the current dependency or license checks, publish a new
release containing the fixes instead of moving the old tag or bypassing checks.

## Develop from source

Install Node.js 24 (`nvm use`) and pnpm 11 (`npm install -g pnpm@11.24.0`;
do not use Corepack). Docker provides the local database and object storage.

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
pnpm --filter @apiora/backend admin:hash-password 'your-password'
```

Fill the secret values, including the printed bcrypt hash in single quotes. For
host-based development, the password in `DATABASE_URL` must match
`POSTGRES_PASSWORD`. Then start the local services and application:

```bash
pnpm db:setup
pnpm dev
```

Frontend: http://localhost:4200. API: http://localhost:3000/v1.

## Docker stack

This section builds application images from source. For prebuilt release images, use [Published images](#published-images). Use the same `.env` / `.env.secrets` as local install.

```bash
pnpm docker:check
pnpm docker:up
```

Compose starts PostgreSQL, one-shot migration, the API, and the frontend behind nginx.

| Service | URL |
|---------|-----|
| Frontend | http://localhost:8080 |
| API | http://localhost:3000/v1 |
| PostgreSQL | `127.0.0.1:5432` |

Optional frontend env: `DOCS_URL` (documentation site; default `https://docs.apiora.studio`).

```bash
pnpm docker:ps
pnpm docker:logs
pnpm docker:down
```

Root Compose builds `DATABASE_URL` from `POSTGRES_*`. For host-based `pnpm dev`, the password in `DATABASE_URL` (`.env`) must still match `POSTGRES_PASSWORD` (`.env.secrets`). Keep bcrypt hashes single-quoted in `.env.secrets` so `$` is preserved.

## Commands

| Command | Action |
|---------|--------|
| `pnpm dev` | API + frontend + package watches |
| `pnpm dev:back` / `dev:front` | API only / frontend only |
| `pnpm db:setup` | Postgres (Docker) + schema |
| `pnpm docker:up` / `docker:down` | Full container stack |
| `pnpm docker:up:loadtest` | Same stack + backend CPU/RAM limits (see `compose.loadtest.yaml`, `scripts/k6/`) |
| `pnpm build` | Workspace packages |
| `pnpm test:back` / `test:front` | Unit tests |
| `pnpm lint:back` / `lint:front` | ESLint |
| `pnpm docs:dev` | Docs site (:3001) |
| `pnpm storybook` | UI catalog (:6006) |
| `pnpm bruno:open` | Bruno API collection |

Daily contributor loop: [Development workflow](./docs/guides/02-development.md).

## Corporate proxy

If `pnpm install` fails behind a proxy or npm mirror, configure pnpm locally (do not commit these URLs):

```bash
pnpm config set proxy "http://<corporate-proxy-host>:<port>"
pnpm config set https-proxy "http://<corporate-proxy-host>:<port>"
pnpm config set registry "https://<internal-registry>/api/npm/<repo>/"
pnpm install
```

Use `pnpm config set strict-ssl false` only as a last resort when TLS to the mirror fails.

## Corporate Git TLS (ruleset clone)

At startup the API **clones** `DEFAULT_RULESET_REPO_URL` with the system `git` CLI (HTTPS + libcurl/OpenSSL), then seeds the Business API / Universal / Main builtins. Admin ruleset import/sync uses the same path.

If the Git host uses a **corporate or self-signed certificate** that is not in the container/OS trust store, clone fails with e.g. `SSL certificate … self-signed certificate in certificate chain`.

**Preferred fix:** install the corporate CA (or full chain) into the image/host trust store and restart the API.

**Last resort** — set on the **backend** process (e.g. in `apps/backend/.env`, also picked up by Compose `env_file`):

```bash
GIT_SSL_NO_VERIFY=true
```

This is a **Git** environment variable (libcurl). It disables TLS verification only for `git` invocations (ruleset cache clone and catalogue sync). It does **not** disable Node.js certificate checks (`fetch`, HTTP clients, database drivers, etc.). Prefer a proper CA mount in production; do not confuse this with `NODE_TLS_REJECT_UNAUTHORIZED=0`.

## Layout

```text
apps/backend     Nest API
apps/frontend    Angular app
apps/docs        Docusaurus (sources in ./docs)
packages/        Shared UI, contracts, OpenAPI tooling
docs/            Product, architecture, guides
compose.yaml     Local production-style stack
```

## Local PostgreSQL and S3

```sh
pnpm docker:db:up
pnpm docker:ps
# Before running the updated backend on the host:
pnpm db:migrate
# Requires the AWS CLI; bucket is created automatically by SeaweedFS:
curl --fail http://localhost:8333/healthz
AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test aws --endpoint-url http://localhost:8333 s3api head-bucket --bucket apiora-dev
```

S3 is at `http://localhost:8333` for host-based NestJS, or
`http://seaweedfs:8333` inside Compose. The `seaweedfs_data` named volume
persists its metadata and objects. Compose uses the project's fixed SeaweedFS
4.52 image, with [mini mode](https://github.com/seaweedfs/seaweedfs/wiki/Quick-Start-with-weed-mini)
seeding the bucket and credentials. No extra initialization service or script.
Backend E2E tests provision their own PostgreSQL and SeaweedFS containers.
The snapshot integration suite also exercises LocalStack.

`pnpm docker:up` builds the worker, reads the engine identity from that image,
and starts the API and worker with the same identity. The API waits for
PostgreSQL migrations and SeaweedFS. The worker starts once the API is ready.
Only PostgreSQL and SeaweedFS have persistent volumes in this stack. The API
uses a writable temporary mount for Git and ruleset preparation.

Set `APIORA_S3_ENDPOINT`, `APIORA_S3_BUCKET`, `APIORA_S3_REGION` and
`APIORA_S3_FORCE_PATH_STYLE` in `.env`; credentials belong in `.env.secrets`
(local values: `test` / `test`). For S3-compatible storage, supply the endpoint, bucket,
region and credentials; the Nest adapter is identical. Compose uses
`APIORA_S3_DOCKER_ENDPOINT` if its in-network endpoint needs overriding.

From phase 6, every save uses an immutable snapshot and a durable primary job.
A synchronized **and promoted** bundle is required. `apps/linter` is the only
execution engine; NestJS has no in-memory scheduler or fallback. Build it and
configure the exact `APIORA_LINTER_ENGINE_ID` in both processes, using the same
Node.js runtime for identity generation and execution. Run its consumer separately:

```sh
pnpm exec turbo run build --filter=@apiora/linter
node apps/linter/dist/main.js --engine-id
# Export DATABASE_URL, S3 variables and the returned APIORA_LINTER_ENGINE_ID.
pnpm --filter @apiora/linter start --consume
```

The consumer does not load `.env` files or run migrations. For validation,
use the existing Testcontainers suites: they apply migrations to isolated databases.
Do not apply them to an existing development database merely to run tests.
See [the linter runtime instructions](apps/linter/README.md) for configuration,
one-way transition and temporary standalone check retention.


### Initial local immutable ruleset activation

Starting NestJS initializes each missing builtin BPCE version from its local
catalogue files and activates it only if no version is active. Existing active
versions are never replaced on restart. Production must provide a local cache
or configure a pinned Git commit; a mutable remote ref is never fetched silently
at startup. Initialization errors fail startup explicitly.

Imported Git rulesets remain marked not ready until an administrator synchronizes
the selected ruleset (`POST /v1/admin/rulesets/:id/sync`), inspect the returned candidate `id`
and `bundleHash`, then explicitly promote that ID
(`POST /v1/admin/rulesets/:id/promotions`, body `{"versionId":"candidate UUID"}`).
Use the existing admin authentication. For Git-backed rulesets synchronization
imports the configured source; for offline local recovery use the existing
`RulesetCatalogueService.synchronizeDirectory()` on the already seeded catalogue
and its Needs overlay, then `promote()` after reviewing the candidate hash.
No second bootstrap or bypass of immutable versions. Later candidates always require explicit promotion.
Identical content reuses the same version; promoting the already active version
is idempotent. An error `RULESET_VERSION_UNAVAILABLE` indicates this prerequisite,
not a collision on the contract's `info.version`.
