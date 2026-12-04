# Modeling — preserve unsupported schemas during edits

Date: 2026-12-04. Branch: `feature/modeling-improvements`. Baseline: `6eeca3c`.

## Root causes

The visual form was treated as a complete schema representation. Parsing omitted
boolean schemas, defaulted unknown types to string, represented nullable unions
incompletely, and collapsed null annotations/numeric exclusive bounds. Rebuilding
all schemas then wrote that partial projection back over untouched input.
Additional destructive paths were automatic unresolved-reference repair, stale
private endpoint-form payloads overriding native schemas, recursive pruning of
keys named `deprecated` inside schemas/business data, and YAML timestamp coercion.

## Decisions and guarantees

- The canonical session document and native YAML remain authoritative. The form
  carries immutable import provenance under a symbol: original schema and its
  initial editable projection. Comparing the edited projection with that baseline
  identifies explicit changes; unrepresented source values pass through intact.
  This is comparison metadata, not a separately writable contract or persisted
  cache. It survives form spreads, is never serialized to JSON/studio payloads,
  and is regenerated from native schemas on hydration.
- Unsupported unions, booleans, scoped `$id` schemas and numeric OAS 3.1 exclusive
  bounds receive an explicit Code Editor/read-only representation. They are never
  rebuilt as editable strings. Primitive/reference arrays retain the compact UX.
- Normal Modeling edits patch existing native YAML nodes. Only the schema catalog
  or selected inline request/response schema and existing private studio payloads
  are owned by that edit; unrelated paths/info/components are not reconstructed.
  Swagger 2 uses `definitions`; OAS 3 uses `components.schemas`.
- Existing comments/nodes are retained where possible. Property/model renames
  keep their mapping position. Exact file bytes/quote style are not guaranteed;
  untouched subtree semantics are required and compared in tests.
- Local references in known schema positions, including self/subschema refs and
  conditional schema keywords, follow intentional model renames. External refs,
  `$id` scopes, examples/defaults and opaque keyword data are not guessed at.
  Imported comparison provenance is updated as well, so a later edit cannot
  restore the old reference. Referenced models or models containing schema
  identifiers/anchors cannot be deleted visually; Code Editor is required.
- Unresolved references are retained for diagnosis rather than silently converted
  to strings/empty objects. Empty/colliding names are refused. Unrepresented
  required names and JavaScript-prototype-like property names are retained.
- Native endpoint schemas override stale persisted form projections when loading
  or applying Code Editor text. Inline provenance is restored on reload. Existing
  live form drafts are not overwritten on ordinary endpoint selection.
- YAML core scalar semantics preserve date-like strings. Schema annotations and
  payload objects are not recursively pruned as operation metadata.
- No-op projections do not write a session revision or increment the form save
  trigger. Accepted edits retain the existing debounce, save queue, If-Match,
  request identities and HTTP 412 behavior. No linter mechanism was changed.

The shared graph/YAML safety primitives are prerequisites of conservative patching
and source comparison. Full read-only loading, identity-preserving alias cloning,
cycle/resource tests and real-pipeline measurements are completed separately by
`fix(modeling): safely handle cyclic and shared YAML aliases`; see the
[combined P0 validation](./modeling-p0-validation.md).

## Evidence

`modeling-integrity.spec.ts` in studio-spec converts the original defect fixtures
into preservation assertions, including booleans, unions, inferred objects,
nulls, numeric bounds, const, additional/unevaluated properties, mixed keywords
and extensions. It also checks sibling create/rename/delete, required names,
inline hydration, date strings and rename-then-edit provenance.

Frontend utility/component tests check targeted ownership, comments, atomic
session writes, no-ops, read-only nodes and rejected names/removals. Browser tests
exercise all three OAS families, reorder and unchanged neighbors, Code Editor,
reload/download, inline rehydration and reference-safe renames/deletion refusal.
The smoke commands now assert success rather than report expected defects:

```sh
pnpm --filter @apiora/studio-spec build
node scripts/modeling-p0-repro.mjs
node scripts/modeling-p0-repro.mjs cyclic
```

Full test counts, backend evidence, performance comparisons and remaining safety
limits are recorded in the combined report rather than inferred from these
package-level assertions.
