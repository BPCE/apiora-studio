# Modules And Conventions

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
│   ├── models/
│   │   └── __fixtures__/
│   ├── ports/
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
- errors: meaningful business error names such as `WorkspaceSlugAlreadyExistsError`.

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
