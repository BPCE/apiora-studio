# @apiora/contracts

Shared API contracts for Apiora: **Zod schemas** plus the **request/response types** inferred from them, consumed by both the Nest backend (`@apiora/backend`) and the Angular app (`@apiora/frontend`).

One source of truth for every HTTP shape. The backend derives its DTOs and runtime validation from these schemas, and the frontend derives its types and runtime response validation from the same schemas.

## Why

- No duplicated interfaces between back and front.
- Validation and types stay in sync: the type is `z.infer` of the schema that also validates at runtime.
- The OpenAPI document is generated from these schemas (code-first), so the spec never drifts from the code.

## Install (already wired)

Both apps depend on it through the workspace protocol:

```json
"@apiora/contracts": "workspace:*"
```

The package ships compiled output (ESM, CJS, and `.d.ts`). It must be built before the apps consume it.

## Scripts

| Script | Action |
|--------|--------|
| `pnpm --filter @apiora/contracts build` | Build `dist/` (ESM + CJS + types) with tsup |
| `pnpm --filter @apiora/contracts build:watch` | Rebuild on change (used by `pnpm dev`) |
| `pnpm --filter @apiora/contracts typecheck` | `tsc --noEmit` |

`pnpm build` at the monorepo root builds all packages, including this one.

## Structure

```text
src/
  common/
    enums.ts            Shared enums (project type, spec family, steps, ...)
    pagination.ts       PaginationQuerySchema + paginated(itemSchema) helper
    error-response.ts   ErrorResponseSchema
    openapi.ts          Field helpers that keep clean OpenAPI output
    index.ts
  auth/                 login request, auth (token) response
  admin/                admin login request, admin auth response
  project/              project entity, create/update requests, list/spec/lint responses
  workspace/            workspace entity, create/reset/update requests, list response
  index.ts              Barrel re-exporting every schema and type
```

Each domain folder exports, per file, a `XxxSchema` (the Zod schema) and a `Xxx` type derived from it.

## Conventions

### Schema then type

```ts
export const WorkspaceSchema = z.object({ /* ... */ });
export type Workspace = z.infer<typeof WorkspaceSchema>;
```

### Request types use `z.input`

When a schema has `.default(...)` fields, use `z.input` so the type matches what a client sends (defaulted fields optional), not the parsed output (where they are required):

```ts
export type CreateProjectRequest = z.input<typeof CreateProjectRequestSchema>;
```

### Requests are strict

Request schemas use `.strict()` so unknown fields are rejected (HTTP 400), matching the previous `forbidNonWhitelisted` behavior. This also emits `additionalProperties: false` in OpenAPI.

### OpenAPI field helpers (`common/openapi.ts`)

Use these instead of raw `z.uuid()` / `z.iso.datetime()` / `z.int()` so the generated OpenAPI stays clean (no noisy `pattern` or safe-integer `maximum`):

| Helper | Output |
|--------|--------|
| `uuidField(example?)` | `string, format: uuid` |
| `dateTimeField()` | `string, format: date-time` |
| `emailField(example?)` | `string, format: email` |
| `positiveIntField(example)` | positive `integer` |
| `countField(example)` | non-negative `integer` |

Attach examples and descriptions with `.meta({ example, description })`.

### No `.meta({ id })`

Schemas are intentionally left without an OpenAPI `id`. With an `id`, nestjs-zod extracts the schema to per-DTO `$defs`, which `@nestjs/swagger` then duplicates under namespaced names (`ListProjectsResponseDtoProject`). Without it, shapes inline cleanly into each DTO and the schema list stays one component per DTO.

## Adding a contract

See the end-to-end guide: [../../docs/guides/04-shared-contracts.md](../../docs/guides/04-shared-contracts.md).
