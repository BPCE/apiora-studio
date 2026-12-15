# OpenAPI tooling packages

Shared libraries for `@apiora/oas-diagnostics`, `@apiora/oas-parser`, `@apiora/oas-spectral`, and `@apiora/studio-spec`. Used by the Nest backend, the Angular app, and planned VS Code / CLI tooling.

## Packages

| Package | Folder | Role | Runtime |
|---------|--------|------|---------|
| `@apiora/oas-diagnostics` | [oas-diagnostics](https://github.com/BPCE/apiora-studio/blob/main/packages/oas-diagnostics/README.md) | Shared diagnostic types, Spectral mapping, YAML line resolution | Browser + Node |
| `@apiora/oas-parser` | [oas-parser](https://github.com/BPCE/apiora-studio/blob/main/packages/oas-parser/README.md) | Syntax + structural validation (`checkOpenApi`) | Browser + Node |
| `@apiora/oas-check` | [oas-check](https://github.com/BPCE/apiora-studio/blob/main/packages/oas-check/README.md) | Selectable style rulesets for OAS Check (`checkOpenApiWithRuleset`) | Browser + Node |
| `@apiora/oas-diff` | [oas-diff](https://github.com/BPCE/apiora-studio/blob/main/packages/oas-diff/README.md) | Semantic OpenAPI diff (`diffOpenApi`) | Browser + Node |
| `@apiora/oas-spectral` | [oas-spectral](https://github.com/BPCE/apiora-studio/blob/main/packages/oas-spectral/README.md) | Spectral lint + ruleset resolution (`lintOpenApiContent`) | Node only |
| `@apiora/studio-spec` | [studio-spec](https://github.com/BPCE/apiora-studio/blob/main/packages/studio-spec/README.md) | Studio OpenAPI spec model: journey step forms, `x-apiora` extensions, YAML build/parse | Browser + Node |

Planned later:

| Package | Role |
|---------|------|
| Admin ruleset catalogue API | `rulesets_global` + project `active_ruleset_id` |

## `@apiora/oas-parser` vs `@apiora/oas-spectral`

```text
@apiora/oas-parser    →  "Is the document readable and structurally valid?"
@apiora/oas-spectral  →  "Does it pass Spectral / governance rules?"
```

| | `@apiora/oas-parser` | `@apiora/oas-spectral` |
|--|----------------------|-------------------------|
| Engine | YAML parse + Apiora structural rules | Spectral (`oas` ruleset) |
| Speed | Sync, on every keystroke (debounced) | Async, on save / server worker |
| Browser | Yes | No |
| Source of truth for governance | No | Yes |

## Dependency graph

```text
@apiora/contracts
        │
@apiora/oas-diagnostics
        │
        ├── @apiora/oas-parser
        │       ├── @apiora/oas-check
        │       └── @apiora/oas-diff
        └── @apiora/oas-spectral
                │
        @apiora/studio-spec (frontend studio journey; depends on oas-parser + oas-diagnostics)
                │
        apps/backend (worker + PUT /spec admission)
        apps/frontend (session SoT, YAML editor, journey step forms, OAS tools)
        (future) apps/vscode-extension
```

## Backend integration

| Flow | Package |
|------|---------|
| `PUT /spec` admission | `validateProjectSpecYaml` from `@apiora/oas-parser` |
| Background lint worker | `lintOpenApiFile` + `resolveRuleset` from `@apiora/oas-spectral` |
| `GET /lint` response mapping | `buildLintSummary`, `hasLintErrors` from `@apiora/oas-diagnostics` |
| Create project skeleton | `buildInitialOpenApiSpecYaml` from `@apiora/oas-parser` |

## Frontend integration

| UI | Package / API |
|----|---------|
| YAML editor Problems (on type) | `checkOpenApiForEditor` from `@apiora/studio-spec` |
| OAS Diff | `diffOpenApi` from `@apiora/oas-diff` |
| OAS Check | `checkOpenApiWithRuleset` from `@apiora/oas-check` |
| OAS Edit | Ace YAML editor + Swagger preview (session `doc`) |
| Journey step forms (Info, Needs, Paths, …) | `@apiora/studio-spec` parse/build helpers |
| Live Form ↔ YAML ↔ Swagger | `ProjectSpecSessionService` ([Studio spec session](./11-studio-spec-session.md)) |
| Spec snapshots (hydrate / persist YAML) | `loadSpecSnapshotsFromYaml`, `buildProjectPersistedYaml` from `@apiora/studio-spec` |
| Lint field navigation (UI) | `apps/frontend/.../utils/lint/` (`core/`, `navigation/`, `bridge/`; uses `@apiora/studio-spec` types) |
| YAML editor chrome (Ace) | `apps/frontend/.../utils/editor/` |
| **Linter aside tab** | `GET /lint` via `ProjectsService.getLint()` + `ProjectLinterPanelComponent` |
| Spectral results display | `@apiora/contracts` `ProjectLintResponse`, `apiora-problem-list` |

## VS Code extension (planned)

Reuse the same three packages in an extension host:

1. **Activation**: `onLanguage:yaml` or custom `openapi` language id.
2. **On type** (debounced): `@apiora/oas-parser` → `DiagnosticCollection`.
3. **On save**: `@apiora/oas-spectral` → merge or replace with Spectral diagnostics.
4. **Optional**: call Apiora API `GET /lint` when a workspace project is linked.

See each package README for code sketches.

## Build and test

From monorepo root:

```bash
pnpm build:openapi
pnpm test:openapi
```

Or per package:

```bash
pnpm --filter @apiora/oas-diagnostics build
pnpm --filter @apiora/oas-spectral test
pnpm --filter @apiora/oas-parser test
pnpm --filter @apiora/oas-check test
pnpm --filter @apiora/oas-diff test
pnpm --filter @apiora/studio-spec build
pnpm --filter @apiora/studio-spec test
```

Root `pnpm build` builds all packages under `packages/**` (including these four).

## Extraction source

| Package | Former location |
|---------|-----------------|
| `@apiora/oas-diagnostics` | `apps/backend/src/common/utils/map-spectral-diagnostics.util.ts`, `spectral-path-to-json-pointer.util.ts`, template `openapi-lint.js` line resolver |
| `@apiora/oas-spectral` | `apps/backend/src/infrastructure/lint/spectral-runner.adapter.ts` |
| `@apiora/oas-parser` | `validate-project-spec-yaml.util.ts`, template structural rules |
| `@apiora/studio-spec` | `apps/frontend/.../utils/openapi-spec-*.util.ts`, `openapi-project-spec-snapshots.util.ts`, `openapi-yaml-parse.util.ts` |

## Related documentation

- [Features and flows: Spectral lint](../product/03-features-and-flows.md)
- [Studio spec session](./11-studio-spec-session.md)
- [Backend data and Drizzle](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/docs/04-data-and-drizzle.md)
- [Packages and workspace](./02-packages-and-workspace.md)

## YAML and AST ownership

`checkOpenApi` parses once and shares that document with structural position
resolution. `@apiora/oas-diagnostics` owns a source-bound AST position resolver for
batch diagnostics, with an explicit dependency on the existing `yaml` runtime.
It uses native ranges and local references rather than indentation heuristics.
Spectral ranges remain preferred when already precise. Style checks and the OAS
Check UI reuse one lazily constructed resolver for each batch.

Modeling keeps its revision-bound snapshot and transactional native clone. Model
renames carry explicit intention from the Angular action to the domain mutation;
a catalog diff alone cannot authorize reference rewriting. Safety inspections,
protected aliases, serialization verification and atomic publication remain required.

`js-yaml` remains in form/import/snapshot adapters. Its default and core schemas do
not have the same timestamp, merge-key, set or YAML 1.1 behavior as `yaml`; the
libraries are not interchangeable without a separate compatibility migration.
See the [dated audit, decisions and measurements](../validation/modeling-architecture-consolidation.md#yaml-and-ast-consolidation--2026-12-15).

The [final PR 209 review](../validation/modeling-architecture-consolidation.md#final-pr-209-engineering-review--2026-12-15)
measures complete Spectral runs and real isolated API/worker scenarios. The durable
worker explicitly disables optional position enrichment. Standalone enriched calls
retain Spectral's original public source document and use native AST fallback only
when its public source locator cannot provide a position. Internal diagnostic paths
preserve literal percent characters; only actual URI reference fragments are decoded.
Ace coordinate conversion occurs at the editor boundary, leaving wire positions
one-based. No result-cache identity or network topology change is required.
