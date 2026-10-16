# Install extras

Start from the root **[README](./README.md)**. This page is only Docker details, extra commands, and corporate proxy.

All commands run from the **repository root**.

## Docker stack

Use the same `.env` / `.env.secrets` as local install.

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
