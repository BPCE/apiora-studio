# Hexagonal Architecture

## Principle

The domain owns the business rules and must not depend on NestJS modules, HTTP, Drizzle, PostgreSQL, or concrete infrastructure services.

The backend uses a modular monolith. Each business capability lives under `src/modules/<feature>` and follows the same three-layer structure:

- `api`: inbound HTTP layer.
- `domain`: business layer.
- `spi`: outbound adapter layer.

Cross-cutting technical contracts used by several features live under `src/shared` (ports + injection tokens). Their implementations live under `src/infrastructure`.

## Layer Responsibilities

### API Layer

The `api` layer exposes the use cases to HTTP.

It contains:

- REST controllers;
- request and response DTOs;
- request mappers and response mappers;
- exception filters;
- API-specific pipes when needed.

Controllers must stay orchestration-only:

1. receive and validate a DTO;
2. map the DTO into a domain model;
3. call one use case;
4. map the domain result into a response DTO.

No business rule, hashing, slug generation, database query, or persistence detail belongs in a controller.

### Domain Layer

The `domain` layer expresses the use cases and business invariants.

It contains:

- models;
- use cases;
- feature ports (`domain/ports`);
- business errors;
- fixtures and unit tests for business behavior.

Use cases own meaningful business decisions: normalization, uniqueness checks, password hashing orchestration, slug generation, tenant scoping, status transitions, and calls to ports.

The domain must not import:

- NestJS modules or framework APIs beyond DI (`@Injectable` / `@Inject`) as a pragmatic Nest compromise;
- DTOs;
- Drizzle entities;
- database clients;
- HTTP exceptions;
- concrete classes from `src/infrastructure` (use `@shared/ports` + tokens instead).

### SPI Layer

The `spi` layer implements domain ports.

It contains:

- adapters;
- persistence entities;
- entity mappers;
- adapter tests.

Adapters translate between domain models and technical storage. They should not decide business behavior. If removing a line changes a business invariant, that line belongs in a use case, not in an adapter.

### Shared

`src/shared` is the technical boundary between domain and infrastructure for cross-cutting concerns:

- ports: password hashing, token issuance, app config subset, storage, Spectral runner, ruleset cache, active ruleset usage;
- injection tokens for those ports and for feature ports;
- neutral auth token payload types.

`src/common` is unrelated: pure helpers, pipes, constants — not ports.

Domain depends on `@shared/*`. Infrastructure implements the ports. Nest modules bind them with `provide + useExisting`.

Feature SPI adapters (`modules/<feature>/spi`) may import that feature's domain models and ports; that is expected. Shared infra must not depend on a feature domain for its public contract.

### Infrastructure

`src/infrastructure` holds Nest wiring and concrete adapters/services: config parsing, bcrypt/JWT, local FS storage, Spectral, database drivers, guards, etc.

Infrastructure may import domain models and shared ports. Domain must never import infrastructure implementations.

## Dependency Direction

Allowed dependencies:

- `api -> domain`
- `spi -> domain`
- `domain -> shared` (ports + tokens only)
- `infrastructure -> shared` (implements ports)
- `spi -> infrastructure/database` (persistence drivers)
- `module -> api/domain/spi` for Nest provider wiring

Forbidden dependencies:

- `domain -> api`
- `domain -> spi`
- `domain -> infrastructure`
- `api -> spi`

## Dependency Injection

Feature ports are TypeScript interfaces in `domain/ports`. Shared technical ports live in `src/shared/ports`. Runtime tokens are centralized in `src/shared/tokens/port.tokens.ts`.

Nest modules bind adapters with `provide + useExisting`, so use cases depend on a port token while Nest reuses the concrete adapter instance.

Example provider shape:

```ts
{
  provide: WORKSPACE_PORT,
  useExisting: WorkspaceAdapter,
}
```

Shared technical ports follow the same pattern:

```ts
{
  provide: PASSWORD_HASHER_PORT,
  useExisting: PasswordService,
}
```

## Infrastructure Services

Use a port and adapter for every replaceable external concern the domain needs:

- PostgreSQL persistence (feature ports);
- file storage (`STORAGE_PORT`);
- Spectral lint (`SPECTRAL_RUNNER_PORT`);
- password hashing (`PASSWORD_HASHER_PORT`);
- JWT signing and verification (`TOKEN_ISSUER_PORT`);
- app configuration subset (`APP_CONFIG_PORT`);
- default ruleset cache (`RULESET_CACHE_PORT`);
- projects bound to a ruleset (`ACTIVE_RULESET_USAGE_PORT`).

Concrete services live under `src/infrastructure/<concern>` and are bound to shared tokens. Use cases inject ports, never controllers inject adapters.

## Error Handling

Business failures are represented by explicit domain errors. The API layer maps them to HTTP responses through feature-level filters.

Current mapping convention:

- validation business error: `400`;
- authentication failure: `401`;
- authorization failure: `403`;
- missing resource: `404`;
- conflict or duplicate resource: `409`;
- fallback unexpected error: `500`.

## Request Flow

```mermaid
sequenceDiagram
  participant C as Client
  participant API as Controller
  participant M as Mapper
  participant U as Use case
  participant P as Domain or shared port
  participant A as SPI / infra adapter
  participant DB as PostgreSQL

  C->>API: HTTP request
  API->>M: DTO to domain model
  M-->>API: domain input
  API->>U: execute(input)
  U->>P: call port
  P->>A: adapter implementation
  A->>DB: Drizzle query
  DB-->>A: rows
  A-->>U: domain result
  U-->>API: domain output
  API->>M: domain to response DTO
  API-->>C: HTTP response
```

## Current Modules

- `admin-auth`: admin login for the MVP, backed by environment configuration.
- `auth`: workspace login and token issuance.
- `workspace`: admin-owned workspace creation and paginated listing.
- `project`, `ruleset`, `guideline`, `info-extension`, `oas-check`: product features built on the same hexagonal layout.

Planned modules are tracked in [Backend roadmap](./07-backend-roadmap.md).
