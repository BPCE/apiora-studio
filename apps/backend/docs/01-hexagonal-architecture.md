# Hexagonal Architecture

## Principle

The domain owns the business rules and must not depend on NestJS, HTTP, Drizzle, PostgreSQL, or any other external technology.

The backend uses a modular monolith. Each business capability lives under `src/modules/<feature>` and follows the same three-layer structure:

- `api`: inbound HTTP layer.
- `domain`: business layer.
- `spi`: outbound adapter layer.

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
- ports;
- business errors;
- fixtures and unit tests for business behavior.

Use cases own meaningful business decisions: normalization, uniqueness checks, password hashing orchestration, slug generation, tenant scoping, status transitions, and calls to ports or deterministic infrastructure services.

The domain must not import:

- NestJS decorators or modules;
- DTOs;
- Drizzle entities;
- database clients;
- HTTP exceptions.

### SPI Layer

The `spi` layer implements domain ports.

It contains:

- adapters;
- persistence entities;
- entity mappers;
- adapter tests.

Adapters translate between domain models and technical storage. They should not decide business behavior. If removing a line changes a business invariant, that line belongs in a use case, not in an adapter.

## Dependency Direction

Allowed dependencies:

- `api -> domain`
- `spi -> domain`
- `spi -> infrastructure/database`
- `module -> api/domain/spi` for Nest provider wiring

Forbidden dependencies:

- `domain -> api`
- `domain -> spi`
- `domain -> infrastructure/database`
- `api -> spi`

## Dependency Injection

Ports are TypeScript interfaces in `domain/ports`. Runtime tokens are centralized in `src/infrastructure/tokens/port.tokens.ts`.

Nest modules bind adapters with `provide + useExisting`, so use cases depend on a port token while Nest reuses the concrete adapter instance.

Example provider shape:

```ts
{
  provide: WORKSPACE_PORT,
  useExisting: WorkspaceAdapter,
}
```

## Infrastructure Services

Use a port and adapter for replaceable external state:

- PostgreSQL persistence;
- file storage;
- third-party APIs;
- brokers;
- external rule runners.

Use a plain infrastructure service for deterministic stateless primitives:

- password hashing;
- JWT signing and verification;
- UUID generation;
- clock;
- cryptographic helpers.

These services live under `src/infrastructure/<concern>` and are injected into use cases, never controllers.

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
  participant P as Domain port
  participant A as SPI adapter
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

- `admin`: admin login for the MVP, backed by environment configuration.
- `auth`: workspace login and token issuance.
- `workspace`: admin-owned workspace creation and paginated listing.

Planned modules are tracked in [Backend roadmap](./07-backend-roadmap.md).
