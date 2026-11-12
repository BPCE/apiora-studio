# Modules And Conventions

## Module map (onboarding)

Where features and shared infra sit. This is a **module map**, not create/lint sequence detail (see [08](./08-projects-and-spec.md)).

```mermaid
flowchart TB
  subgraph identity["Identity"]
    adminAuth["admin-auth"]
    auth["auth"]
    workspace["workspace"]
  end

  subgraph catalog["Platform catalogue"]
    ruleset["ruleset"]
    guideline["guideline"]
    infoExt["info-extension"]
  end

  subgraph product["Workspace product"]
    project["project"]
    oasCheck["oas-check"]
  end

  subgraph infra["Infrastructure / shared ports"]
    storage["storage<br/>STORAGE_PORT"]
    lint["lint / Spectral<br/>SPECTRAL_RUNNER_PORT"]
    db["database<br/>ACTIVE_RULESET_USAGE_PORT"]
    security["security<br/>JWT / password"]
  end

  adminAuth --> workspace
  auth --> workspace
  project --> ruleset
  project --> storage
  project --> lint
  oasCheck --> ruleset
  oasCheck --> lint
  ruleset --> storage
  ruleset --> db
```

| Area      | Modules                                   | Role                                                 |
| --------- | ----------------------------------------- | ---------------------------------------------------- |
| Identity  | `admin-auth`, `auth`, `workspace`         | Admin + workspace login; workspace CRUD              |
| Catalogue | `ruleset`, `guideline`, `info-extension`  | Platform rulesets / guidelines / OAS info extensions |
| Product   | `project`, `oas-check`                    | Spec file, background lint cache, ad-hoc OAS check   |
| Infra     | `storage`, `lint`, `database`, `security` | Shared ports bound in Nest (`@shared/tokens`)        |

Dependency rule of thumb: **product → catalogue / infra**, never the reverse (no `RulesetModule` → `ProjectModule`).

## Canonical Module Layout

Every business module under `src/modules/<feature>` should follow this layout:

```text
src/modules/<feature>/
├── api/
│   ├── controllers/
│   ├── dtos/
│   │   ├── requests/
│   │   └── responses/
│   ├── filters/
│   └── mappers/
│       ├── requests/
│       └── responses/
├── domain/
│   ├── errors/
│   ├── helpers/            # optional: feature-local functions (not Nest)
│   │   └── __tests__/
│   ├── models/
│   │   └── __fixtures__/
│   ├── ports/
│   ├── services/           # optional: Nest @Injectable domain services only
│   └── use-cases/
│       └── __tests__/
├── spi/
│   ├── adapters/
│   │   └── __tests__/
│   ├── entities/
│   │   └── __fixtures__/
│   └── mappers/
└── <feature>.module.ts
```

If a module does not need persistence yet, `spi` can be absent. If persistence is added later, it must be introduced through a domain port and adapter.

## Naming

Use explicit operation names.

DTOs:

- `create-workspace-request.dto.ts`
- `create-workspace-response.dto.ts`
- `list-workspaces-response.dto.ts`

Mappers:

- `create-workspace-request.mapper.ts`
- `create-workspace-response.mapper.ts`
- `list-workspaces-response.mapper.ts`

Domain:

- models: `<verb-or-noun>-<entity>.model.ts`;
- ports: `<entity>.port.ts`;
- use cases: `<verb>-<entity>.use-case.ts`;
- errors: meaningful business error names such as `WorkspaceSlugAlreadyExistsError`;
- helpers: feature-local functions/modules called by use cases (no Nest DI) — e.g. `import-ruleset-from-source.ts`, `ensure-project-identity-available.ts`;
- services: Nest `@Injectable()` domain collaborators only — e.g. `seed-platform-default-ruleset.service.ts`, `project-lint-scheduler.service.ts`.

Do **not** put plain helpers in `domain/services/`, and do **not** put Nest injectables in `domain/helpers/`. Cross-module pure helpers stay in `src/common/utils`.

SPI:

- adapters: `<feature>.adapter.ts`;
- persistence entities: `<feature>.entity.ts`;
- mappers: `<feature>-entity.mapper.ts`.

Technical contract types use `.type.ts`, for example a JWT payload type.

## Import Rules

Prefer path aliases for cross-layer imports:

- `@modules/*`
- `@infrastructure/*`
- `@shared/*` (ports + injection tokens; domain may import these, never concrete infra)
- `@common/*`
- `@app/*`

Use `import type` for type-only imports.

Inside a small domain folder, relative imports are acceptable when they keep the code clearer or avoid alias friction in tests.

## Model Boundaries

Keep one meaningful model per file. Do not declare command or result interfaces inline inside a port or use case class.

Example shapes for `workspace`:

- `WorkspaceModel`: domain representation of a workspace.
- `CreateWorkspaceModel`: use case input with a plain password.
- `PersistWorkspaceModel`: adapter input with a hashed password.
- `ListWorkspacesModel`: paginated domain result.

Ports should import these models instead of declaring anonymous shapes.

## Controller Pattern

Controllers follow this pattern:

```ts
const model = RequestMapper.toModel(dto);
const result = await this.useCase.execute(model);

return ResponseMapper.toResponse(result);
```

Controllers should inject use cases only. They must not inject adapters, repositories, password services, JWT services, database clients, or configuration services unless the controller itself is purely technical and not part of a business module.

## Mapper Pattern

Mappers perform shape conversion only.

Allowed:

- rename fields;
- convert a DTO object into a domain command;
- convert a domain result into a response DTO.

Not allowed:

- generate slugs;
- normalize emails;
- hash passwords;
- check authorization;
- hide business errors.

If removing mapper code changes business behavior, that code belongs in a use case.

## Use Case Pattern

A use case owns one operation.

Typical responsibilities:

- normalize inputs;
- enforce business rules;
- call one or more ports (feature ports and/or `@shared/ports`);
- return a domain result;
- throw explicit domain errors.

Use cases do not read or write database tables directly.

## Adapter Pattern

An adapter implements one domain port. It can use Drizzle and persistence mappers.

Typical responsibilities:

- translate domain inputs into Drizzle insert or query values;
- execute database queries;
- map rows back to domain models;
- handle technical nullability from storage.

Adapters do not make business choices.

## Adding A New Endpoint

1. Add or update domain models in `domain/models`.
2. Add or update the port contract in `domain/ports` if external state is needed.
3. Implement the use case in `domain/use-cases`.
4. Add business errors in `domain/errors`.
5. Implement or extend the SPI adapter and persistence mapper.
6. Add request and response DTOs.
7. Add API mappers.
8. Add or update the controller route.
9. Map domain errors in the feature filter.
10. Add unit tests and e2e coverage for the impacted behavior.

## Shared Utilities

Pure transformations used by more than one module live under `src/common/utils`.

Examples:

- `slugify`;
- email normalization;
- string or object helpers that are independent from Nest and persistence.

Each shared utility should have colocated unit tests under `src/common/utils/__tests__`.
