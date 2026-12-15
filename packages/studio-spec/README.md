# @apiora/studio-spec

Apiora studio domain model for the project **API journey** (Info, Needs, Paths, Modeling, Security, Endpoints).

One OpenAPI file (`spec.yaml`) is edited through six UI steps. This package holds parse/build logic, form types, and `x-apiora-*` extensions. It is **framework-agnostic** (no Angular).

The Angular studio’s **live** source of truth is `ProjectSpecSessionService`, which uses these helpers to hydrate and to export form patches. See [Studio spec session](../../docs/architecture/11-studio-spec-session.md).

## Modules

| Module | Role |
|--------|------|
| `info` | `info`, servers, contact, license, document assembly |
| `needs` | `x-apiora-needs` extension |
| `paths` | Path rows (Paths step) |
| `modeling` | `components.schemas` modeling tree |
| `security` | Security schemes and global requirements |
| `endpoints` | `x-apiora-endpoints` and path operations |
| `snapshots` | Load studio state from YAML, export vs persist |
| `modeling-yaml-*` | Targeted native AST edits, alias safety, ordering and insertion |
| `yaml` | Structural YAML check adapter (`@apiora/oas-parser`) |

## Related packages

| Package | Role |
|---------|------|
| `@apiora/oas-parser` | Generic OpenAPI structural validation |
| `@apiora/oas-spectral` | Spectral lint |
| `@apiora/contracts` | `ProjectStep`, HTTP API types |

## Build

```bash
pnpm --filter @apiora/studio-spec build
pnpm --filter @apiora/studio-spec test
```

## Usage

```ts
import {
  parseNeedsFromOpenApiYaml,
  buildOpenApiDocument,
  loadSpecSnapshotsFromYaml,
} from '@apiora/studio-spec';
```

## Explicit model renames

Native mutations accept `ModelingEditContext`. A rename must identify both names:
`{ kind: 'model', rename: { from: 'Customer', to: 'Account' } }`.
The removed and inserted schema names must match that intention. Ordinary removal
and insertion never rewrite references. The engine retains the existing native key
and comments for an explicit rename, updates literal schema references, and leaves
annotation data and external references opaque. A rename copies only proposal ancestors containing references
before updating them; the caller and canonical session remain unchanged until
atomic publication. Ordinary edits reuse their proposal without a JS contract clone.

See the [YAML/AST engineering validation](../../docs/validation/modeling-architecture-consolidation.md#yaml-and-ast-consolidation--2026-12-15).
