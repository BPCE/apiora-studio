![bpce_group_logo](./apps/frontend/public/img/RVB_GROUPE_BPCE.jpg)

# Apiora Studio

**Apiora** is an open-source **API Design Studio** built by [BPCE](https://github.com/BPCE): from business needs to standards-compliant OpenAPI, without losing sight of the contract.

Organize work in a **workspace**, design each API through a modular journey (metadata, needs, paths, modeling, security, operations), and follow a **live Swagger UI preview** as you go.

## A propos / About

Apiora Studio s’inscrit dans la démarche Open Source du Groupe BPCE : contribuer à des projets utiles à l’écosystème, fédérer une communauté autour d’outils différenciants, et valoriser nos expertises internes.

---

Apiora Studio is part of the BPCE Group’s Open Source approach: contribute to projects that matter for the ecosystem, unite a community around differentiating tools, and enhance our internal expertise.

## Nos valeurs / Our Values

- 🤝 **Contribuer** — un studio OpenAPI réutilisable, transparent, et ouvert aux contributions
- 👫 **Fédérer** — un parcours API partagé pour les équipes métier, design et ingénierie
- 🥇 **Valoriser** — des règles Spectral, des contrats partagés, et un design system prêts pour la production

---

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

**Prerequisites:** Node.js 24+, pnpm 9, Docker (`package.json` `engines`).

```bash
git clone https://github.com/BPCE/apiora-studio.git
cd apiora-studio
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
```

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

See [CONTRIBUTING.md](./CONTRIBUTING.md). Feedback and pull requests are welcome.

---

**Apiora Studio** · Built by [BPCE](https://github.com/BPCE) · Open source
