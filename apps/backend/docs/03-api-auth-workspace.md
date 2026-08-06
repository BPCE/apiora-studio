# API, Auth, And Workspaces

## API Conventions

The backend uses NestJS URI versioning (`VersioningType.URI`) with default version `1`, so routes are exposed under:

```text
/v1
```

Configuration lives in `src/main.ts` (`app.enableVersioning`) and `src/common/consts/api.const.ts` (`API_VERSION`, `API_VERSION_URI_PREFIX` for Swagger).

Validation is global and strict:

- unknown request properties are rejected;
- DTO validation uses `class-validator`;
- primitive query params can be transformed by pipes;
- controllers return explicit response DTOs.

## Access Model

Routes are private by default. `JwtAuthGuard` is registered globally in `AppModule`.

Access is declared with decorators:

- `@Public()`: unauthenticated route.
- `@Admin()`: admin-only route.
- `@Workspace()`: workspace-authenticated route.
- `@WorkspaceId()`: extracts the workspace id from `payload.sub`.

Admin JWTs and workspace JWTs carry different roles. Workspace-scoped future routes must derive the workspace context from the validated token, not from client-provided identifiers alone.

## Current Public Routes

### Admin Login

```http
POST /v1/admin/auth/login
Content-Type: application/json

{
  "email": "admin@apiora.studio",
  "password": "********"
}
```

Response:

```json
{
  "token": "eyJ..."
}
```

Use the returned token as:

```http
Authorization: Bearer <adminToken>
```

The **V1** admin is configured through environment variables (single admin, no database table):

- `ADMIN_EMAIL`
- `ADMIN_PASSWORD_HASH`

Generate the hash:

```bash
pnpm admin:hash-password "your-password"
```

The backend never stores the admin password in clear text.

**V2 (planned):** table `admin_users`, bootstrap one-shot (`GET/POST /admin/onboarding/*`), then login against the database. See [../../../docs/product/02-roadmap.md](../../../docs/product/02-roadmap.md).

### Workspace Login

```http
POST /v1/auth/login
Content-Type: application/json

{
  "email": "workspace@example.com",
  "password": "********"
}
```

Response:

```json
{
  "token": "eyJ..."
}
```

Workspace credentials are created by an admin when creating a workspace.

## Current Admin Routes

### Create Workspace

```http
POST /v1/workspaces
Authorization: Bearer <adminToken>
Content-Type: application/json

{
  "name": "Retail Platform",
  "email": "retail-platform@example.com",
  "password": "workspace-password"
}
```

Response:

```json
{
  "id": "uuid",
  "name": "Retail Platform",
  "slug": "retail-platform",
  "email": "retail-platform@example.com",
  "status": "active",
  "createdAt": "2026-05-12T09:00:00.000Z",
  "updatedAt": "2026-05-12T09:00:00.000Z"
}
```

The slug is derived in the use case from the workspace name. Password hashing is also owned by the use case, not by the controller or mapper.

### List Workspaces

```http
GET /v1/workspaces?page=1&limit=20
Authorization: Bearer <adminToken>
```

Response:

```json
{
  "items": [
    {
      "id": "uuid",
      "name": "Retail Platform",
      "slug": "retail-platform",
      "email": "retail-platform@example.com",
      "status": "active",
      "createdAt": "2026-05-12T09:00:00.000Z",
      "updatedAt": "2026-05-12T09:00:00.000Z"
    }
  ],
  "page": 1,
  "limit": 20,
  "hasNext": false
}
```

Pagination defaults and caps are centralized in `src/common/consts/pagination.const.ts`.

## Bruno Manual Checks

The Bruno collection is in `bruno/`.

Recommended local flow:

1. Run `admin/login` to save `adminToken`.
2. Run `workspace/create-workspace` to create a workspace and save workspace variables.
3. Run `auth/login` to save the workspace token.
4. Run `workspace/list-workspaces` with the admin token.

Local Bruno environment:

```text
bruno/environments/local.bru
```

## Identity roadmap (V1 / V2 / V3)

| Version | Admin | Workspace access | Collaboration |
|---------|-------|------------------|---------------|
| **V1** (current) | One admin, `.env` | Shared workspace login (email + password in `workspaces` table) | Same creds, Yjs on projects |
| **V2** | `admin_users` + bootstrap, multi-admin | `users` + `workspace_memberships` | Named users, same Yjs model per workspace |
| **V3** | unchanged | membership + **project-level permissions** | Notion-like share / request edit access |

Product detail: [../../../docs/product/02-roadmap.md](../../../docs/product/02-roadmap.md).

## Target API Direction

Workspace-authenticated project routes (see [08-projects-and-spec.md](./08-projects-and-spec.md)):

- `GET /v1/workspaces/current`
- `GET /v1/projects`, `POST /v1/projects`
- `GET /v1/projects/:projectId`
- `GET /v1/projects/:projectId/spec?format=yaml|json`
- `GET /v1/projects/:projectId/lint`
- WebSocket Yjs on `project:{projectId}`

Legacy (to remove): `PATCH /v1/projects/:projectId/steps/:step`.

Planned OAS routes:

- `POST /v1/projects/:projectId/lint`
- `POST /v1/oas/diff`

Planned global catalog routes:

- `GET /v1/rulesets/global`
- `POST /v1/rulesets/global`
- `POST /v1/rulesets/global/:rulesetId/revisions`
- `GET /v1/components/global`
- `POST /v1/components/global`
- `POST /v1/components/global/:componentId/revisions`

Route names can be shortened when the workspace id is always derived from the JWT. The tenant isolation rule is more important than the exact URL shape.

## Error Contract

The current code maps feature-specific domain errors through exception filters.

Target response shape for future consistency:

```json
{
  "code": "WORKSPACE_SLUG_ALREADY_EXISTS",
  "message": "Workspace slug already exists",
  "details": {}
}
```

When adding new endpoints, keep error codes stable and documented because the Angular frontend will use them for user-facing messages.
