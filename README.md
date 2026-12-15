![apiora_logo](./apps/frontend/public/img/logo-reveal.png)

# Apiora Studio

[![Node.js](https://img.shields.io/badge/node-24-brightgreen)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-orange)](https://pnpm.io/)
[![Release](https://img.shields.io/github/v/release/BPCE/apiora-studio?display_name=tag&sort=semver)](https://github.com/BPCE/apiora-studio/releases)
[![License](https://img.shields.io/github/license/BPCE/apiora-studio)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/BPCE/apiora-studio/release.yml?branch=main&label=CI)](https://github.com/BPCE/apiora-studio/actions/workflows/release.yml)

Open-source **API Design Studio** by [BPCE](https://github.com/BPCE): design OpenAPI contracts in a workspace, lint them against your rules, preview them in Swagger UI, and export them.

![apiora_journey](./apps/frontend/public/img/api-journey.png)

## Run with Docker images

Use Docker Engine with Docker Compose v2 and Git. **Node.js and pnpm are not
required on the host.** The configuration below pulls prebuilt images from GHCR;
it does not compile the applications.

### 1. Select a published release

Choose a **published, non-draft release** from [Releases](https://github.com/BPCE/apiora-studio/releases).
Check that it lists all four images: backend, frontend, linter and docs. Use the
same version for all of them. `version.txt`, a merged release PR or a draft release
does not mean its images have been published. The `latest` tag follows successful
publication; pin a version for a repeatable installation.

```bash
git clone --depth 1 https://github.com/BPCE/apiora-studio.git
cd apiora-studio
export APIORA_VERSION='REPLACE_WITH_PUBLISHED_VERSION' # Without the leading v.
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
```

### 2. Configure storage, rulesets and admin access

Edit the two environment files before starting the stack:

| File                        | Values to configure                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| `apps/backend/.env`         | PostgreSQL database/user, browser origins, S3 settings and the default ruleset source.                  |
| `apps/backend/.env.secrets` | `POSTGRES_PASSWORD`, a `JWT_SECRET` of at least 32 characters, `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH`. |

The included PostgreSQL and SeaweedFS services provide a single-host stack with
persistent volumes. Set matching S3 credentials in `.env.secrets`. For an existing
S3-compatible service, see [storage configuration](./INSTALL.md#local-postgresql-and-s3).
The backend runs in production mode: select a reviewed, full Git commit SHA for
`DEFAULT_RULESET_REF`, or mount a prepared local ruleset cache. See
[ruleset initialization](./INSTALL.md#initial-local-immutable-ruleset-activation).

If GHCR requires authentication, log in with `docker login ghcr.io` using an
account/token with permission to read the packages. An internal mirror can be
selected with `APIORA_IMAGE_REGISTRY`.

Generate the admin password hash with the backend image; Docker pulls that image
if it is not already present. The following commands work in Bash or Zsh and
read the password without echoing it or putting it in the command history:

```bash
printf 'Admin password: '
IFS= read -r -s APIORA_ADMIN_PASSWORD
printf '\n'
printf '%s' "$APIORA_ADMIN_PASSWORD" | docker run --rm --interactive --network none --entrypoint node \
  "${APIORA_IMAGE_REGISTRY:-ghcr.io/bpce}/apiora-studio-backend:$APIORA_VERSION" \
  -e 'const fs = require("node:fs"); const bcrypt = require("bcrypt"); const password = fs.readFileSync(0, "utf8"); if (!password) process.exit(1); console.log(bcrypt.hashSync(password, 10));'
unset APIORA_ADMIN_PASSWORD
```

Paste the hash into `ADMIN_PASSWORD_HASH` in `.env.secrets`, **inside single
quotes** so Compose preserves the `$` characters. Never commit secrets.

Once the environment files are complete, define a Compose command for this
terminal and pull the full stack:

```bash
compose() {
  docker compose -f compose.yaml -f compose.images.yaml \
    --env-file apps/backend/.env --env-file apps/backend/.env.secrets "$@"
}
compose pull
```

### 3. Start the stack

Read the engine identity from the **same linter image** that will run in Compose,
then share it with both the API and worker:

```bash
export APIORA_LINTER_ENGINE_ID="$(compose run --rm --no-deps -T linter --engine-id)"
compose config --quiet
compose up --detach --no-build --wait
compose ps
```

Compose runs database migrations before the API, waits for storage and API
readiness, and starts the linter consumer. The frontend proxies API requests to
the backend; the docs service serves the compiled documentation.

| Service       | URL                      |
| ------------- | ------------------------ |
| App           | http://localhost:8080    |
| API           | http://localhost:3000/v1 |
| Documentation | http://localhost:3001    |

Open [admin login](http://localhost:8080/admin/login) with the admin email and the
password you hashed. Create a workspace, then open the app and join it.

```bash
compose logs --follow backend linter frontend docs
compose down # Keeps PostgreSQL and S3 volumes.
```

Ports are bound to loopback. For a shared deployment, configure public origins,
TLS/reverse proxy, storage credentials and `DOCS_URL` for the browser-visible docs
address. Read the [deployment and upgrade notes](./INSTALL.md#published-images).

## Develop from source

Contributors need **Node.js 24**, **pnpm 11** and Docker. Follow
[the source installation guide](./INSTALL.md#develop-from-source) for package
installation, local services and the development commands.

## Next

| | |
|--|--|
| Commands, Docker, proxy, Git TLS | [INSTALL.md](./INSTALL.md) |
| First-use walkthrough | [Getting started](./docs/guides/01-getting-started.md) |
| Contribute | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| Product and architecture | [docs/](./docs/README.md) |
| Security reports | [SECURITY.md](./SECURITY.md) |

Licensed under [Apache 2.0](./LICENSE).
