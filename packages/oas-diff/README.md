# @apiora/oas-diff

Semantic OpenAPI comparison. Runs in the browser and Node. No Spectral.

Used by the OAS Diff tool. Later: CLI / VS Code.

| Package | Role |
|---------|------|
| `@apiora/oas-parser` | Parse YAML and confirm the root is an object |
| **`@apiora/oas-diff`** | **This package:** path-level changes + aligned canonical JSON lines |

Comparison is **document-based**, not raw YAML text: key order and whitespace do not count as a change.

## Install (monorepo)

```json
{
  "dependencies": {
    "@apiora/oas-diff": "workspace:*"
  }
}
```

```ts
import { diffOpenApi } from '@apiora/oas-diff';

const result = diffOpenApi(olderYaml, newerYaml);
// { ok, identical, summary, changes, lines } | { ok: false, error }
```

`changes` use JSON Pointer paths (`#/info/version`). `lines` is a two-column view of canonical JSON (sorted keys).

## Scripts

| Script | Action |
|--------|--------|
| `pnpm build` | Build `dist/` |
| `pnpm test` | Unit tests |
