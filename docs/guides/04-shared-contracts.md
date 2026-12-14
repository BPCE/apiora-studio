# Shared contracts (`@apiora/contracts`)

How request/response shapes flow from a single Zod schema to the backend DTOs, the OpenAPI document, and the frontend types and runtime validation.

Package reference: [@apiora/contracts](https://github.com/BPCE/apiora-studio/blob/main/packages/contracts/README.md).

## Overview

```text
packages/contracts (Zod schema)
        │
        ├──> backend: createZodDto(Schema) ──> @Body() validation
        │                                  └──> @nestjs/swagger ──> openapi.json
        │
        └──> frontend: type = z.infer(Schema)
                       Schema.parse(response) at runtime
```

The schema is the only source of truth. Validation, DTO classes, OpenAPI, frontend types: all derive from it.

## Why code-first (not design-first)

A single team owns both ends and everything is TypeScript, so the schema can express rich validation (custom messages, `.strict()`, defaults, refinements) that a hand-written OpenAPI would lose. The spec is a generated artifact (`apps/backend/openapi/openapi.json`), produced from the code, so it never drifts. If an external consumer ever needs a client, generate it from the emitted `openapi.json`.

## Add a new contract end to end

Example: a `GET /v1/widgets/:id` endpoint returning a `Widget`.

### 1. Define the schema in `@apiora/contracts`

Create `packages/contracts/src/widget/widget.schema.ts`:

```ts
import { z } from 'zod';

import { dateTimeField, uuidField } from '../common/openapi';

export const WidgetSchema = z.object({
  id: uuidField(),
  name: z.string().meta({ example: 'Primary widget' }),
  createdAt: dateTimeField(),
});

export type Widget = z.infer<typeof WidgetSchema>;
```

For a request body, make it strict and use `z.input` for the type:

```ts
export const CreateWidgetRequestSchema = z
  .object({
    name: z.string().min(1).meta({ example: 'Primary widget' }),
  })
  .strict();

export type CreateWidgetRequest = z.input<typeof CreateWidgetRequestSchema>;
```

Export from `packages/contracts/src/widget/index.ts` and add `export * from './widget';` to `packages/contracts/src/index.ts`.

### 2. Build the package

```bash
pnpm --filter @apiora/contracts build
```

The apps consume `dist/`, so a rebuild is required after editing schemas (or run `build:watch`).

### 3. Backend: wrap the schema in a DTO

`apps/backend/src/modules/widget/api/dtos/responses/widget-response.dto.ts`:

```ts
import { WidgetSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class WidgetResponseDto extends createZodDto(WidgetSchema) {}
```

`createZodDto` produces a class that:

- carries the Zod schema for runtime validation when used in `@Body()`;
- carries the OpenAPI metadata so `@nestjs/swagger` documents it.

### 4. Backend: reference the DTO in the controller

```ts
@Get(':id')
@ApiOkResponse({ type: WidgetResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
async get(@Param('id', ParseUUIDPipe) id: string): Promise<WidgetResponseDto> {
  // ...
}
```

A DTO only appears in `openapi.json` when a route references it (via `@ApiResponse({ type })` or `@Body()`). Declaring the class is not enough on its own.

### 5. Frontend: consume the type and validate the response

```ts
import { WidgetSchema } from '@apiora/contracts';
import { map } from 'rxjs';

import type { Widget } from '@apiora/contracts';

get(id: string): Observable<Widget> {
  return this.http
    .get<unknown>(`${API_BASE_URL}/widgets/${id}`)
    .pipe(map((res) => WidgetSchema.parse(res)));
}
```

The HTTP response is typed `unknown` on purpose: `HttpClient`'s generic is an unchecked assertion, while `Schema.parse(res)` actually verifies the data and returns the inferred `Widget` type.

## Validation pipeline (backend)

Two global pipes coexist in `apps/backend/src/main.ts` (mirrored in the e2e bootstrap):

1. `ClassValidatorValidationPipe`: the class-validator pipe, patched to skip Zod DTOs (otherwise `whitelist` would strip their properties).
2. `ZodValidationPipe`: a custom pipe (`common/pipes/zod-validation.pipe.ts`) that validates Zod DTOs and formats errors as `{ statusCode, message: string[], error }`, matching the class-validator error contract the frontend expects.

As modules migrate fully to Zod, class-validator can eventually be dropped.

## OpenAPI generation

`apps/backend/src/openapi/swagger.ts` builds the document with `@nestjs/swagger`, then runs `cleanupOpenApiDoc` (nestjs-zod). Generate the file with:

```bash
pnpm --filter @apiora/backend openapi:generate
```

Output: `apps/backend/openapi/openapi.json` and `.yaml`, plus Swagger UI at `/v1/docs`.

## Checklist when changing a contract

- [ ] Edit the schema in `packages/contracts/src/...`
- [ ] `pnpm --filter @apiora/contracts build`
- [ ] Backend: DTO is `createZodDto(Schema)` and referenced by a route
- [ ] `pnpm --filter @apiora/backend openapi:generate` and check `/v1/docs`
- [ ] Frontend: type imported from `@apiora/contracts`, response validated with `Schema.parse`
- [ ] `pnpm test:back`, `pnpm test:front`, `pnpm --filter @apiora/backend lint`
