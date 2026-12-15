# @apiora/oas-diagnostics

Shared OpenAPI problem types and helpers. Used by `@apiora/oas-parser`, `@apiora/oas-spectral`, the Angular app, and future tooling (CLI, VS Code extension).

Zero runtime dependencies. Safe in the browser and Node.

| Package | Role |
|---------|------|
| **`@apiora/oas-diagnostics`** | **This package:** shared types, Spectral mapping, YAML line resolution |
| `@apiora/oas-parser` | Syntax + structural validation (`checkOpenApi`) |
| `@apiora/oas-spectral` | Spectral lint + ruleset resolution (Node only) |

## What `@apiora/oas-diagnostics` provides

- `OpenApiDiagnostic` and `CheckProblem` types
- Spectral result mapping (`mapSpectralDiagnostics`)
- JSON Pointer helpers (`spectralPathToJsonPointer`, `yamlLineForPointer`)
- Summary helpers (`buildLintSummary`, `hasLintErrors`)
- YAML position attachment for editor integrations

## Install (monorepo)

```json
{
  "dependencies": {
    "@apiora/oas-diagnostics": "workspace:*"
  }
}
```

```bash
pnpm --filter @apiora/oas-diagnostics build
```

## Usage

```ts
import {
  mapSpectralDiagnostics,
  buildLintSummary,
  yamlLineForPointer,
} from '@apiora/oas-diagnostics';

const diagnostics = mapSpectralDiagnostics(spectralResults);
const summary = buildLintSummary(diagnostics);
const line = yamlLineForPointer(yamlSource, '#/paths/~1users/get');
```

## VS Code extension

Use `@apiora/oas-diagnostics` as the shared model between `@apiora/oas-parser`, `@apiora/oas-spectral`, and the editor UI.

| Step | API |
|------|-----|
| Normalize Spectral output | `mapSpectralDiagnostics()` (after `@apiora/oas-spectral`) |
| Consume parser output | `CheckProblem[]` from `@apiora/oas-parser` |
| Resolve line in YAML | `yamlLineForPointer(yaml, pointer)` |
| VS Code `Diagnostic` | Map `OpenApiDiagnostic.line` / `.column` to `vscode.Range` (1-based lines in Apiora) |
| Problems tree / counts | `buildLintSummary()`, `hasLintErrors()` |

Example sketch (with `@apiora/oas-spectral`):

```ts
import * as vscode from 'vscode';
import { lintOpenApiContent } from '@apiora/oas-spectral';

const diagnostics = await lintOpenApiContent(document.getText());
const vscodeDiagnostics = diagnostics.map((item) => {
  const line = Math.max(0, (item.line ?? 1) - 1);
  const range = new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER);
  return new vscode.Diagnostic(range, item.message, vscode.DiagnosticSeverity.Error);
});

collection.set(document.uri, vscodeDiagnostics);
```

Typical pairing:

- `@apiora/oas-parser` on `onDidChangeTextDocument` (fast feedback)
- `@apiora/oas-spectral` on save (Spectral, governance source of truth)

## Batch YAML positions

`yamlLineForPointer` resolves one pointer. For a batch, create one source-bound resolver
and reuse it; pass the matching `yaml` document when the operation already parsed it.
Only pass a freshly parsed document whose ranges match that exact source; mutated
Modeling transaction ASTs are not source-position indexes.
The resolver follows only local JSON Pointer references and never retrieves resources.
It returns a zero-based line, falling back to the deepest existing parent; a missing
root property has no position. Alias and local-reference cycles terminate without
expanding the document. Source ranges from incomplete YAML are best effort.

```ts
import { createYamlPositionResolver } from '@apiora/oas-diagnostics';

const resolveLine = createYamlPositionResolver(yamlSource);
const lines = pointers.map((pointer) => resolveLine(pointer));
```

`attachYamlPositions` constructs this index lazily at most once per batch and retains
precise non-root Spectral ranges. No AST or position index is cached globally.

## Scripts

| Script | Action |
|--------|--------|
| `pnpm build` | Build `dist/` |
| `pnpm test` | Unit tests (Vitest) |

## Related packages

- `@apiora/oas-parser` - syntax and structural validation
- `@apiora/oas-spectral` - Spectral lint runner
- `@apiora/contracts` - HTTP API shapes (`ProjectLintResponse`)

### Pointer encoding and retained source positions

Diagnostic pointers emitted by `spectralPathToJsonPointer` keep literal percent
characters; their `#` marker does not make them URI-encoded fragments.
`jsonPointerToSegments(pointer)` preserves that contract. Actual OpenAPI `$ref`
fragments use `jsonPointerToSegments(ref, 'uri-fragment')`, decoding URI escapes
exactly once before RFC 6901 escaping. Do not URI-decode persisted diagnostic paths.

`attachYamlPositions` accepts an optional source line resolver. The Spectral package
provides one backed by the original public Spectral source document, retaining the
native resolver only where public locations are unavailable (notably aliases).
Neither resolved document data nor mutated Modeling AST ranges replace source maps.
See the [final PR review](../../docs/validation/modeling-architecture-consolidation.md#final-pr-209-engineering-review--2026-12-15).
