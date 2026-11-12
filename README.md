![apiora_logo](./apps/frontend/public/img/logo-reveal.png)

# Apiora Studio

[![Node.js](https://img.shields.io/badge/node-24-brightgreen)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-orange)](https://pnpm.io/)
[![Release](https://img.shields.io/github/v/release/BPCE/apiora-studio?display_name=tag&sort=semver)](https://github.com/BPCE/apiora-studio/releases)
[![License](https://img.shields.io/github/license/BPCE/apiora-studio)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/BPCE/apiora-studio/release.yml?branch=main&label=CI)](https://github.com/BPCE/apiora-studio/actions/workflows/release.yml)

Open-source **API Design Studio** by [BPCE](https://github.com/BPCE): design OpenAPI contracts in a workspace, lint them against your rules, preview them in Swagger UI, and export them.

![apiora_journey](./apps/frontend/public/img/api-journey.png)

## Install

You need **Node.js 24** (`.nvmrc`; `nvm use`), **pnpm 11** (`npm install -g pnpm@11.24.0`, do not use Corepack), and **Docker**.

```bash
git clone https://github.com/BPCE/apiora-studio.git
cd apiora-studio
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
```

Fill `apps/backend/.env.secrets`:

| Variable | What to put |
|----------|-------------|
| `POSTGRES_PASSWORD` | `apiora` (matches the example `DATABASE_URL` in `.env`) |
| `JWT_SECRET` | Any string, at least 32 characters |
| `ADMIN_EMAIL` | The admin login, e.g. `admin@example.com` |
| `ADMIN_PASSWORD_HASH` | Output of the command below |

```bash
pnpm --filter @apiora/backend admin:hash-password 'your-password'
```

Paste the printed hash into `ADMIN_PASSWORD_HASH` (keep the single quotes). Then:

```bash
pnpm db:setup
pnpm dev
```

| | URL |
|--|-----|
| App | http://localhost:4200 |
| API | http://localhost:3000/v1 |

### First login

1. Open [http://localhost:4200/admin/login](http://localhost:4200/admin/login) with `ADMIN_EMAIL` and the password you hashed.
2. Create a workspace (name, team email, team password).
3. Open [http://localhost:4200](http://localhost:4200) and join that workspace.

Never commit `.env.secrets`.

### Docker (optional)

Same env files, then:

```bash
pnpm docker:up
```

App: http://localhost:8080 · API: http://localhost:3000/v1. Stop with `pnpm docker:down`. Extra commands, corporate proxy, and Git TLS (`GIT_SSL_NO_VERIFY` for ruleset clone only): **[INSTALL.md](./INSTALL.md)**.

## Next

| | |
|--|--|
| Commands, Docker, proxy, Git TLS | [INSTALL.md](./INSTALL.md) |
| First-use walkthrough | [Getting started](./docs/guides/01-getting-started.md) |
| Contribute | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| Product and architecture | [docs/](./docs/README.md) |
| Security reports | [SECURITY.md](./SECURITY.md) |

Licensed under [Apache 2.0](./LICENSE).
