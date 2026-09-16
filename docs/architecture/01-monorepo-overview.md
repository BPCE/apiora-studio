# Monorepo overview

## Goals

The monorepo supports the Apiora open-source platform with:

- A **framework-agnostic** design contract (`@apiora/design-tokens`)
- A **reference Angular UI kit** (`@apiora/angular-ui`)
- The **official Angular application** (`@apiora/frontend`)
- The **NestJS API** (`@apiora/backend`) in the same workspace
- **Storybook** (`@apiora/storybook`) as the public UI catalog

Community teams can ship alternative UIs (for example React) against the same tokens without forking the whole platform.

## Layer model

```mermaid
flowchart TB
  subgraph apps["Applications"]
    F["apps/frontend: product features, routes, API"]
    B["apps/backend: REST API, auth, persistence"]
    ST["apps/storybook: UI catalog (Storybook)"]
  end
  subgraph libs["Workspace packages"]
    SS["packages/studio-spec: journey forms, YAML snapshots"]
    OAS["packages/oas-*: parse, lint, diagnostics"]
    C["packages/contracts: shared Zod API schemas"]
  end
  subgraph uikit["UI kit"]
    AU["packages/angular-ui: standalone Angular components"]
  end
  subgraph design["Design foundation"]
    DT["packages/design-tokens: CSS variables + component CSS"]
  end
  apps -->|workspace:*| libs
  libs -->|workspace:*| uikit
  uikit -->|workspace:*| design
```

## Responsibility boundaries

### `@apiora/design-tokens`

- CSS custom properties (colors, spacing, radius, motion)
- **`components.css`**: shared classes (`apiora-btn`, `apiora-input`, tabs, nav, …)
- No UI components in TypeScript
- Publishable to npm for React/Vue/other kits

### `@apiora/angular-ui`

- Presentational Angular components
- `ThemeService` for light/dark on `document.documentElement`
- Built with **ng-packagr** (Angular 21)
- **No** HTTP, routing, or Apiora business rules
- `peerDependencies` on `@angular/core` and `@apiora/design-tokens`

### `@apiora/frontend`

- Lazy routes per domain (`landing`, `admin`, `workspace`, `projects`, journey steps)
- Signal-based feature stores, `ProjectsService` against `/v1/projects`
- Journey step forms + YAML editor via `@apiora/studio-spec` snapshots, live SoT in `ProjectSpecSessionService` ([Studio spec session](./11-studio-spec-session.md))
- Spectral Problems panel via `GET /lint` (poll after `PUT /spec`)
- Imports UI from `@apiora/angular-ui`, never duplicated markup

### Shared libraries

| Package | Role |
|---------|------|
| `@apiora/contracts` | Zod API schemas shared by backend and frontend |
| `@apiora/oas-parser` | Structural YAML/OpenAPI validation |
| `@apiora/oas-check` | Selectable style rulesets (OAS Check) |
| `@apiora/oas-diff` | Semantic OpenAPI document comparison |
| `@apiora/oas-spectral` | Spectral lint (backend worker) |
| `@apiora/oas-diagnostics` | Diagnostic types and Spectral mapping |
| `@apiora/studio-spec` | Studio journey model, `x-apiora` extensions, YAML build/parse |

See [Openapi Tooling Packages](./10-openapi-tooling-packages.md).

### `@apiora/backend`

- NestJS 11 hexagonal modules in `apps/backend`
- PostgreSQL (Drizzle) + filesystem storage for `spec.yaml`
- Shared HTTP contracts via `@apiora/contracts` (not a separate `shared-types` package)

## Naming conventions

| Concern | Convention | Example |
|---------|------------|---------|
| Folder under `apps/` | Short name | `apps/frontend` |
| npm package name | Scoped | `@apiora/frontend` |
| UI component selector | `apiora-*` | `apiora-button` |
| CSS token prefix | `--apiora-` | `--apiora-color-primary-500` |
| Template CSS classes | `apiora-*` on host | `apiora-btn-primary` |

## Why pnpm workspaces (not Nx)

- Simple linking via `workspace:*`
- Each app keeps its native CLI (Angular, Nest)
- Add Turborepo or Nx later only if CI/build graphs become painful

## Open-source publishing

Packages under `packages/` can be published independently:

1. `@apiora/design-tokens`
2. `@apiora/angular-ui`

`@apiora/frontend` remains the reference application. It may stay in the same public repo without npm publish.

External consumers replace `workspace:*` with semver:

```json
"@apiora/angular-ui": "^0.1.0"
```

## Delivery order

1. Tokens and `components.css` stable in `@apiora/design-tokens`
2. Primitives in `@apiora/angular-ui` + Storybook
3. OpenAPI tooling packages + `@apiora/studio-spec`
4. Features in `@apiora/frontend` (wired to REST API today; Yjs later)
5. Yjs collaboration and remaining product modules (OAS tools, rules, shared assets)

## Repository layout

```text
./
  apps/
    backend/           @apiora/backend
    frontend/          @apiora/frontend
    storybook/         @apiora/storybook
  packages/
    contracts/         @apiora/contracts
    design-tokens/     @apiora/design-tokens
    angular-ui/        @apiora/angular-ui
    oas-diagnostics/   @apiora/oas-diagnostics
    oas-parser/          @apiora/oas-parser
    oas-spectral/        @apiora/oas-spectral
    studio-spec/         @apiora/studio-spec
  docs/
    product/
    architecture/
    guides/
    tracking/
```
