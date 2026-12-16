# Technical architecture

How the monorepo is built. To run it, use the root **[README](https://github.com/BPCE/apiora-studio/blob/main/README.md)**.

## Index

| #   | Document                                                       | Content                                                             |
| --- | -------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1   | [Monorepo Overview](./01-monorepo-overview.md)                 | Layers, boundaries, open-source strategy                            |
| 2   | [Packages and Workspace](./02-packages-and-workspace.md)       | pnpm, `workspace:*`, UI build                                       |
| 3   | [Backend Stack and Modules](./03-backend-stack-and-modules.md) | NestJS, modules, spec + Yjs flows                                   |
| 4   | [File Storage](./04-file-storage.md)                           | `spec.yaml`, catalogs, `StorageAdapter`                             |
| 5   | [Postgresql Schema](./05-postgresql-schema.md)                 | V1 tables, lint, catalogs                                           |
| 6   | [Realtime Collaboration](./06-realtime-collaboration.md)       | Yjs, WebSocket, multi-instance                                      |
| 7   | [Security and Deployment](./07-security-and-deployment.md)     | TLS, JWT, tenant, deployment                                        |
| 8   | [Design System](./08-design-system.md)                         | Tokens, `@apiora/angular-ui`, Storybook                             |
| 9   | [Frontend Application](./09-frontend-application.md)           | Angular scaffold, API base URL, feature layout                      |
| 10  | [Openapi Tooling Packages](./10-openapi-tooling-packages.md)   | `oas-parser`, `oas-spectral`, VS Code reuse                         |
| 11  | [Studio Spec Session](./11-studio-spec-session.md)             | In-memory OpenAPI SoT: form, Ace, Swagger, debounced PUT            |
| 12  | [Lint Engine v2](./12-linter-v2.md)                            | Durable jobs, immutable inputs, Piscina and conditional publication |
| 13  | [Lint Engine v2 Migration](./13-linter-v2-migration.md)        | Eight-phase implementation plan and acceptance criteria             |

The [original lint audit](./apiora-lint-audit.md) is available in English.
Actual implementation and measurement results are listed in the [validation reports](../validation/linter-v2/README.md).

## Backend implementation docs

Hexagonal architecture, HTTP contracts, tests:

- [Backend docs](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/docs/README.md)

## Product specifications

- [README](../product/)
