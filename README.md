![apiora_logo](./apps/frontend/public/img/logo-reveal.png)

# Apiora Studio

[![Node.js](https://img.shields.io/badge/node-%3E%3D24-brightgreen)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-orange)](https://pnpm.io/)
[![Release](https://img.shields.io/github/v/release/BPCE/apiora-studio?display_name=tag&sort=semver)](https://github.com/BPCE/apiora-studio/releases)
[![License](https://img.shields.io/github/license/BPCE/apiora-studio)](./LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/BPCE/apiora-studio/ci.yml?branch=main&label=CI)](https://github.com/BPCE/apiora-studio/actions/workflows/ci.yml)

**Apiora** is an open-source **API Design Studio** built by [BPCE](https://github.com/BPCE): from business needs to standards-compliant OpenAPI description.

✏️ Organize work in **workspaces**, **design** each API through a modular API journey (info, needs, paths, modeling, security, endpoints), and follow a **live Swagger UI preview** as you go.  

🛡️ **Check** API compliance on the fly against your company's **governance rules** using the linter.  


🚀 **Export** the OpenAPI document to your registry and **publish** it on your portal.

![apiora_journey](./apps/frontend/public/img/api-journey.png)

## About

Apiora Studio is part of the BPCE Group’s Open Source approach: contribute to projects that matter for the ecosystem, unite a community around differentiating tools, and enhance our internal expertise.

## Our Values

- 🤝 **Contribute** — a reusable, transparent OpenAPI studio open to contributions
- 👫 **Unite** — a shared API journey for business, design, and engineering teams
- 🥇 **Enhance** — Spectral rules, shared contracts, and a design system ready for production

## Stack

pnpm workspace: **NestJS** API, **Angular** frontend, design system, and OpenAPI tooling.

| Area | Path |
|------|------|
| API | `apps/backend` |
| Frontend | `apps/frontend` |
| Docs site | `apps/docs` |
| Shared packages | `packages/*` |
| Documentation | [`docs/`](./docs/README.md) |

## Quick start

**Prerequisites:** Node.js 24+, pnpm 11 (`npm install -g pnpm@11.24.0`; do not use corepack), Docker (`package.json` `engines`).

```bash
git clone https://github.com/BPCE/apiora-studio.git
cd apiora-studio
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
```

`pnpm install` also installs **Husky** git hooks (`prepare`). On commit, **lint-staged** runs ESLint (`--fix`) on staged backend/frontend files so formatting/lint issues are caught before push/CI.

Generate your admin password hash (no default credentials are shipped):

```bash
pnpm --filter @apiora/backend admin:hash-password 'your-password'
```

Paste the printed bcrypt hash into `apps/backend/.env.secrets` as `ADMIN_PASSWORD_HASH`. Set `ADMIN_EMAIL`, a strong `JWT_SECRET`, and `POSTGRES_PASSWORD`; for host-based development, use the same database password in `DATABASE_URL` inside `apps/backend/.env`. Then:

```bash
pnpm db:setup
pnpm dev
```

| Service | URL |
|---------|-----|
| API | http://localhost:3000/v1 |
| Angular | http://localhost:4200 |

Admin sign-in: use the email and password you configured (never commit `.env.secrets`).

Full install and commands: **[INSTALL.md](./INSTALL.md)**.

## Documentation

| Section | Topic |
|---------|--------|
| [Guides](./docs/guides/) | Getting started, development, Bruno |
| [Architecture](./docs/architecture/) | Workspace layout, backend, security |
| [Product](./docs/product/) | Scope, roadmap, features |
| [Tracking](./docs/tracking/) | Backend V1 checklist |

Browse as a site: `pnpm docs:dev` (port 3001).

## License

Licensed under the [Apache License 2.0](./LICENSE).

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and the [Code of Conduct](./CODE_OF_CONDUCT.md).
Feedback and pull requests are welcome.

## Security

See [SECURITY.md](./SECURITY.md) to report a vulnerability privately.

---

**Apiora Studio** · Built by [BPCE](https://github.com/BPCE) · Open source
