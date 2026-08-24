# @apiora/oas-check

Browser-safe OpenAPI **style** checks with selectable rulesets. Complements `@apiora/oas-parser` (structure) and `@apiora/oas-spectral` (governance on the server).

Used by the OAS Check tool. Spectral remains the source of truth for project lint; this package is for ad-hoc files that are not a studio project yet.

| Ruleset | operationId | summary | tags | 4xx response |
|---------|-------------|---------|------|--------------|
| BPCE strict | error | warn | warn | warn |
| OAS recommended | warn | warn | off | off |
| Lightweight | off | off | off | off |

Structural problems from `@apiora/oas-parser` are always included.

## Usage

```ts
import { checkOpenApiWithRuleset } from '@apiora/oas-check';

const result = checkOpenApiWithRuleset(yaml, 'bpce-strict');
// { ok, parseOk, problems, summary }
```

## Scripts

| Script | Action |
|--------|--------|
| `pnpm build` | Build `dist/` |
| `pnpm test` | Unit tests |
