# Apiora Backend Documentation

Backend documentation for the NestJS 11 API.

## Table of contents

1. [Hexagonal architecture](./01-hexagonal-architecture.md)
2. [Modules and conventions](./02-modules-and-conventions.md)
3. [API, auth, and workspaces](./03-api-auth-workspace.md)
4. [Data and Drizzle](./04-data-and-drizzle.md)
5. [Testing and quality](./05-testing-and-quality.md)
6. [Security and operations](./06-security-and-operations.md)
7. [Backend roadmap](./07-backend-roadmap.md)
8. [Projects, spec file, and lint](./08-projects-and-spec.md) **(main product API)**
9. [Projects and autosave (legacy)](./09-projects-and-autosave.md)
10. [Immutable ruleset bundles](./10-ruleset-bundles.md)

## Quick links

| Need                           | Doc                                                                                                                               |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Run API + Bruno end-to-end     | [../README.md](../README.md)                                                                                                      |
| Module map                     | [02](./02-modules-and-conventions.md#module-map-onboarding)                                                                       |
| DTOs and shared Zod contracts  | [shared contracts guide](../../../docs/guides/04-shared-contracts.md), [@apiora/contracts](../../../packages/contracts/README.md) |
| Where `spec.yaml` lives        | [../README.md](../README.md#file-storage-project-specs), [08](./08-projects-and-spec.md)                                          |
| Lint behaviour and `hasErrors` | [08](./08-projects-and-spec.md#lint-spectral), [../README.md](../README.md#3-edit-spec-and-lint)                                  |
| Task checklist                 | [../../../docs/tracking/backend/01-v1-roadmap.md](../../../docs/tracking/backend/01-v1-roadmap.md)                                |

## V1 summary (current code)

| Topic                   | Approach                                                |
| ----------------------- | ------------------------------------------------------- |
| User contract           | Immutable S3 snapshots with PostgreSQL revision metadata |
| Read / replace spec     | `GET` / `PUT /v1/projects/:id/spec`                     |
| Lint                    | Spectral async after write; `GET .../lint` reads cache  |
| Editing (target studio) | Yjs + WebSocket (not implemented yet)                   |
| Steps UI                | Frontend only; `current_step` is a resume pointer       |
| Step drafts API         | Removed                                                 |

Product-level detail: [`../../../docs/product/README.md`](../../../docs/product/README.md).

## Purpose

- Help contributors follow hexagonal rules and run tests locally.
- Describe **implemented** project and lint behaviour (file + `project_lint_state`).

Every new module must follow [01-hexagonal-architecture.md](./01-hexagonal-architecture.md).
