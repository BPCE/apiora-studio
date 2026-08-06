# Security And Operations

## Baseline

The backend should be secure by default:

- all routes are private unless marked with `@Public()`;
- JWT role checks are explicit;
- passwords are never stored in clear text;
- environment values are validated at startup;
- database and storage access stay behind adapters;
- tenant-scoped resources use the authenticated workspace context.

## Environment Configuration

Configuration is centralized under `src/infrastructure/config`.

Main variables:

- `PORT`
- `DATABASE_URL`
- `POSTGRES_DB`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `POSTGRES_PORT`
- `JWT_SECRET`
- `JWT_EXPIRES_IN`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD_HASH`

Do not read `process.env` directly outside configuration bootstrap code unless there is a documented technical reason.

## Passwords

Admin and workspace passwords must be hashed with bcrypt before persistence or comparison.

Generate an admin hash locally with:

```bash
pnpm admin:hash-password "your-admin-password"
```

Operational rules:

- never commit real secrets;
- never log plain passwords;
- never return password hashes through API responses;
- rotate credentials when local or CI secrets are exposed.

## JWT

The backend uses JWT for stateless API authentication.

Rules:

- keep `JWT_SECRET` strong and environment-specific;
- use short expiration windows in shared environments;
- separate admin and workspace roles in token payloads;
- validate both authentication and role authorization;
- derive tenant context from the validated token.

Future production deployments should define a key rotation process.

## Tenant Isolation

Workspace data must not leak across workspaces.

Rules for future workspace-scoped modules:

- do not trust `workspaceId` from a request body;
- prefer `@WorkspaceId()` for current workspace routes;
- when a route contains a workspace id, compare it with the JWT context unless the route is admin-only;
- keep global catalogs such as rulesets and shared assets explicitly documented as cross-workspace resources.

## Validation

Global validation is configured with:

- `whitelist: true`;
- `forbidNonWhitelisted: true`;
- `transform: true`.

Each request DTO should declare validation decorators for all public inputs. Business validation that depends on state or product rules belongs in use cases.

## Brute Force And Rate Limiting

Rate limiting is not implemented yet, but should be added before shared environments are exposed.

Priority endpoints:

- `POST /v1/admin/auth/login`
- `POST /v1/auth/login`
- V2 only: admin bootstrap endpoints (`/admin/onboarding/*`) when `admin_users` exists

Recommended controls:

- per-IP throttling;
- per-identifier throttling;
- structured auth failure logs;
- alerting on repeated failures.

## Logging

Logs should support diagnosis without leaking sensitive data.

Do not log:

- plain passwords;
- password hashes;
- full JWT values;
- full OpenAPI documents unless explicitly enabled in a controlled debug mode;
- secrets or database URLs.

Recommended fields:

- request id;
- actor role;
- actor id or workspace id when safe;
- route;
- status code;
- error code;
- latency.

## Deployment

Target deployment remains a modular monolith:

```mermaid
flowchart TB
  U[Users] --> LB[Load balancer with TLS]
  LB --> API1[NestJS instance]
  LB --> API2[NestJS instance]
  API1 --> PG[(PostgreSQL)]
  API2 --> PG
  API1 --> ST[(File storage or volume)]
  API2 --> ST
```

No microservices are required for V1. Horizontal scaling is possible if the API stays stateless and shared storage is available for file-backed revisions.

## Health And Operations

Future operational endpoints should include:

- liveness check;
- readiness check;
- database connectivity;
- storage availability when file-backed features are implemented.

Pre-production checklist:

- HTTPS enabled.
- Strong JWT secret configured.
- Real admin password hash configured.
- PostgreSQL backup and restore tested.
- Database migrations are automated.
- E2E tests pass against deployment-like configuration.
- Auth failure logs and 5xx errors are monitored.
- Cross-workspace access tests pass.

## Future Hardening

Before production, add:

- rate limiting;
- structured logging;
- request correlation;
- health checks;
- audit events;
- migration gate in CI/CD;
- secret rotation procedure;
- explicit CORS policy for the Angular frontend.
