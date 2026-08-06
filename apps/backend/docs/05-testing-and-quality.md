# Testing And Quality

## Test Stack

The backend uses:

- Jest for unit tests;
- `ts-jest`;
- `jest-mock-extended` for port and service mocks;
- Supertest for HTTP e2e tests;
- Testcontainers (`@testcontainers/postgresql`) for e2e PostgreSQL (Docker required on the host and in CI).

## Commands

```bash
pnpm lint
pnpm lint:fix
pnpm test
pnpm test:watch
pnpm test:cov
pnpm test:e2e
pnpm openapi:generate
pnpm build
```

Run `pnpm lint` and `pnpm test` for normal backend changes. Run `pnpm test:e2e` when routes, guards, filters, database schema, or module wiring change. Run `pnpm openapi:generate` when you change controllers or DTOs that affect the public HTTP contract (writes `openapi/openapi.json` and `openapi/openapi.yaml`, requires the same env as boot; see `README.md`).

## Unit Tests

Unit tests are colocated with the code they verify.

Current conventions:

```text
src/modules/<feature>/domain/use-cases/__tests__/*.spec.ts
src/modules/<feature>/spi/adapters/__tests__/*.spec.ts
src/common/utils/__tests__/*.spec.ts
```

Fixtures live in `__fixtures__` folders close to the models or entities they represent.

Unit tests should focus on business behavior:

- successful use case execution;
- validation and normalization rules;
- duplicate or conflict handling;
- explicit domain errors;
- adapter mapping behavior;
- shared utility edge cases.

## E2E Tests

E2E tests live under:

```text
test/e2e/<feature>/<action>.e2e.spec.ts
```

Expected structure:

- top-level `describe`: `[e2e] <Feature>Controller - <action>`;
- nested `describe`: `Errors`;
- nested `describe`: `Success`.

The e2e runtime:

1. starts a dedicated PostgreSQL container via Testcontainers (ephemeral host port, no fixed `docker run` name);
2. loads committed `test/support/.env.test` for fixed JWT and admin values, then writes gitignored `test/support/.env.e2e.generated` with only the dynamic `DATABASE_URL` (and container id for teardown) so Jest workers see the DB after `globalSetup` (Jest isolates `globalSetup` in another process; see `test/README.md`);
3. pushes the Drizzle schema;
4. boots the Nest app with the same URI versioning and validation setup as production;
5. removes the container in `globalTeardown` (by container id).

CI needs a Docker daemon (for example the default `docker` service on GitHub Actions `ubuntu-latest`).

Support files live in `test/support`. See `test/README.md` for how Jest, Testcontainers, and the generated `.env.e2e.generated` file interact.

## What To Test By Layer

### Domain

Test use cases with mocked ports and infrastructure services.

Assertions should verify:

- returned domain model;
- called ports;
- business errors;
- invariant boundaries.

### SPI

Test adapters when mapping or database behavior is non-trivial.

Assertions should verify:

- persisted shape;
- null handling;
- uniqueness behavior when relevant;
- conversion from database rows to domain models.

### API

Prefer e2e tests for HTTP behavior.

Assertions should verify:

- validation errors;
- authentication and authorization;
- status codes;
- response shape;
- important side effects in database-backed flows.

## Quality Gates

Before merging a backend feature:

```bash
pnpm lint
pnpm test
pnpm test:e2e
pnpm build
```

For documentation-only changes, tests are not required unless code snippets or commands were changed in a way that needs verification.

## Coverage Strategy

Coverage should scale with risk.

Minimum expectations:

- every use case has unit tests;
- every domain error path is covered;
- every public or protected route has e2e coverage for success and important errors;
- every shared utility has edge-case tests;
- every security guard behavior has focused tests.

Future modules such as project specs, OAS lint, diff, rulesets, and shared assets should include both domain tests and e2e tests because they affect persisted product contracts.

## Review Checklist

Use this checklist for backend PRs:

- The domain does not import NestJS, DTOs, Drizzle, or HTTP exceptions.
- Controllers only orchestrate.
- Mappers only convert shapes.
- Use cases own business rules.
- Adapters own persistence details only.
- New errors are mapped by a feature filter.
- New routes are protected explicitly.
- Tenant scope comes from the JWT where required.
- Tests cover success and failure paths.
- `pnpm lint` passes.
