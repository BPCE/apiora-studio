# Product documentation

Functional and product specifications for **Apiora**: an API Design Studio SaaS (Angular, NestJS, PostgreSQL, Yjs collaboration).

## Index

| # | Document | Content |
|---|----------|---------|
| 1 | [Scope and Vision](./01-scope-and-vision.md) | Vision, V1 scope, glossary, product modules |
| 2 | [Roadmap](./02-roadmap.md) | V1, V2, V3 roadmap (auth, collaboration, permissions) |
| 3 | [Features and Flows](./03-features-and-flows.md) | Screens, journeys, REST and WebSocket API |
| 4 | [Business Journey](./04-business-journey.md) | Non-technical guide for business teams |
| 5 | [Shared Assets Git Catalog](./05-shared-assets-git-catalog.md) | Shared Assets: Git-backed org/workspace catalog, `swagger-parser` classification |

## V1 decisions (summary)

- **Admin**: single account via `.env` (`ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`).
- **Workspace**: **shared** team credentials (workspace JWT).
- **REST project**: PostgreSQL metadata + **one `spec.yaml`** on disk.
- **Editing**: Yjs + WebSocket, no Save button; Spectral lint in the background.
- **Export**: YAML or JSON **at any time**.
- **Out of V1**: named users, per-project permissions (V2/V3), Git-backed Shared Assets catalog (see [Shared Assets Git Catalog](./05-shared-assets-git-catalog.md)), "contract completed" status.

## Implementation status

| Shipped | Planned |
|---------|---------|
| Admin + workspaces + workspace JWT | Named users (V2) |
| Project CRUD + on-disk `spec.yaml` | Yjs / WebSocket collaboration |
| `GET` / `PUT` spec, async Spectral lint | OpenAPI import, admin rulesets |
| Frontend: landing, admin, workspace, project journey, lint panel | OAS tools, rules, shared assets modules |
| `@apiora/studio-spec` + OpenAPI tooling packages | Docusaurus public docs site |

Technical detail: [Architecture](../architecture/), [Backend docs](../../apps/backend/docs/README.md).
