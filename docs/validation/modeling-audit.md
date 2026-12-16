# Modeling audit and improvements

Date: 2026-12-04. Branch: `feature/modeling-improvements`.

See the subsequent [final diff and live-pipeline review](./modeling-final-review.md) for real backend measurements and confirmed P0 reproductions.

The subsequent [P0 implementation and validation](./modeling-p0-validation.md)
records the now-implemented integrity/YAML fixes, expanded real tests and measured
performance regressions. Original findings below are retained as audit evidence.

## Scope and evidence

This audit covers the Angular Modeling workspace, `@apiora/studio-spec`, the
shared project spec session/save pipeline, and the backend spec write boundary.
Findings below distinguish code observations, executed tests and unverified risks.
The implementation covers anonymous compositions, bracket array labels and
sibling reordering. No linter, job, lease, deduplication or cache changes were made.

## Architecture and source of truth

- `project-modeling.page.ts` coordinates the workspace, selection, schema forms,
  Code Editor and preview. Its action, session, reconciliation and persistence
  helpers already separate these responsibilities; no workspace redesign was needed.
- `ModelingExplorerComponent` renders model folders, operation-based Requests and
  Responses, and studio Parameters. Examples was a placeholder. Imported reusable
  request bodies, responses, parameters and examples are now listed separately
  inside the corresponding existing folders, using their actual YAML keys.
- `ModelingFieldsTreeComponent` coordinates recursive `ModelingFieldRowComponent`
  instances. Fields have stable IDs, children, expansion state and optional
  `isSchema`, `$ref` and extra metadata. `isSchema` identifies an anonymous
  composition member rather than a named property. Array items are structural
  children and never object properties.
- `modeling-schema-parse.ts`, `modeling-schema-build.ts` and `modeling-form.ts`
  parse, normalize and rebuild editable schemas. Unsupported root schemas are
  partitioned into passthrough schemas. References are kept as leaves; the tree
  does not recursively expand referenced models, including self/circular references.
- `ProjectSpecSessionService` holds the canonical JS document and its export and
  persisted YAML representations atomically. The form and preview are projections.
  There was no reusable AST/CST stored in this session. Ordering therefore stays
  in the canonical YAML, with no sidecar order property or local order store.
- The backend `SaveProjectSpecUseCase.execute()` validates YAML and passes the
  original content to `ProjectSpecRevisionService`. This change uses the existing
  revision-aware save path, acknowledgement fencing and serialized client queue.
  The backend was inspected, not modified.

## Capability audit

| Area                 | Existing support / limitation                                                                                         | Delivered behavior                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Model lifecycle      | Create, rename, delete, shared toggle, description and example controls                                               | Preserved; no unrelated lifecycle refactoring                                                                        |
| Named objects        | Recursive fields, required flags and detail modal constraints                                                         | Preserved; recursive sibling ordering added                                                                          |
| Compositions         | Parser already read nested allOf/oneOf/anyOf; anonymous slots had an object/model-only menu and object-only expansion | Slots now allow refs, objects, arrays, primitives and nested compositions without invented property names            |
| Composition members  | Non-object/non-ref members were coerced to object during parsing; sibling schema keywords could be discarded          | Member types, empty object alternatives, ref metadata and adjacent composition/object keywords are retained          |
| OAS versions         | Swagger 2 and OpenAPI 3.0/3.1 via existing adapters                                                                   | Definitions are reordered at the Swagger root; oneOf/anyOf creation is excluded for Swagger 2                        |
| Arrays               | Recursive items retained in the schema; item names appeared as editable `items` rows                                  | Labels use `[Customer]`, `[string]`, `[[number]]`; item rows hide the technical name; YAML still uses `items`        |
| Array objects        | Object item children already represented recursively                                                                  | Expandable bracket-labeled branches; nested properties can be ordered                                                |
| References           | Local refs, picker and reconciliation; references displayed without expanding their targets                           | Circular references remain finite; no new reference traversal                                                        |
| Constraints          | Common flags, string/numeric constraints, enum/default/example and extra keys                                         | Preserved for reorder; details remain accessible for anonymous/item rows                                             |
| Requests / Responses | Existing entries are operations, not only reusable components                                                         | Operation order is represented by native `paths` / method map order; reusable components also have independent lists |
| Parameters           | Existing studio parameters live in `x-apiora-modeling-parameters`                                                     | Their order persists in that payload; native reusable parameters reorder in their actual OpenAPI map                 |
| Examples             | Placeholder despite imported native components                                                                        | Existing reusable OAS 3 examples can be reordered in `components.examples`                                           |
| Export / navigation  | Locked export session already protects imported contract text until user edits                                        | Reorder commits are read by Code Editor, save, reload and export; browser coverage verifies this                     |

## Reordering design

The existing Angular CDK drag/drop dependency is reused. Each sibling collection
has an isolated drop list. Only a discrete handle starts dragging; inputs, type
menus and checkboxes remain editing controls. Lists are not connected across
parents or categories. Search disables list sorting to avoid hidden-item ambiguity.
Alt+ArrowUp/Alt+ArrowDown on a focusable handle provides keyboard ordering.
Escape cancels the pending drop, and pointer release restores the list.

During drag, CDK only updates its visual position/placeholder. There is no call
from drag movement to YAML parsing, serialization, saving, schema reconstruction
or preview invalidation. An unchanged drop emits no edit. Invalid/stale targets
are rejected before committing any session state.

At drop, the existing YAML nodes in the selected mapping or sequence are moved
using the installed `yaml` parser. Names and values are not recreated. Existing
comments, descriptions, constraints, refs, examples and extensions remain on the
same nodes. Anchor order is verified during serialization; a move that would put
an alias before its anchor is rejected rather than rewriting the reference.
The canonical JS projection copies only the affected collection and ancestors.
Stable field IDs and expansion flags survive reordering. Index-based field
selection is cleared to prevent selecting a different field accidentally.

One session revision then queues the existing save path once. The existing
export/private-extension merge has a fast path for an already synchronized
persisted document, preventing a subsequent full dump from removing its comments.
An inline operation schema's corresponding existing studio field payload is
updated in the same mutation to avoid restoring an old order after hydration.

Two structural details matter:

- Native OpenAPI paths group operations by path. Moving an operation between
  different paths moves its path group; moving within one path orders its methods.
  Requests and Responses reflect this shared canonical order. An arbitrary
  independent order for each of those two projections would require another
  ordering source, which this implementation deliberately does not introduce.
- Studio Parameters remain private studio data and are omitted from public
  exports by the existing extension-stripping rules. Reordering them does not
  invent native parameter declarations or alter that existing export behavior.
  Actual reusable OpenAPI parameters are listed and reordered separately.

Serialization may normalize quoting/whitespace; this is not byte-preserving YAML
editing. The tests compare semantics and retain comments/anchors explicitly.

## Performance measurements

Local Node 24.15.0, installed `yaml` package, warm process. Run:

```sh
node --experimental-strip-types scripts/benchmark-modeling-order.mts
pnpm --filter @apiora/frontend test:e2e modeling-improvements.spec.ts --grep benchmark
```

The pure drop mutation benchmark uses one large object with three lines per
property. Two warmups and ten samples per size; medians in milliseconds:

| YAML lines |  Parse | Mutation | Serialization |  Total |
| ---------: | -----: | -------: | ------------: | -----: |
|      1,002 |   6.39 |     0.02 |          1.66 |   7.93 |
|      3,000 |  16.62 |     0.04 |          4.05 |  21.20 |
|     10,002 |  79.42 |     0.08 |         13.69 |  93.20 |
|     20,001 | 246.45 |     0.16 |         26.55 | 273.36 |

Each helper invocation performs one parse and one serialization; no-op moves
return before either operation. The merge of unsynchronized private extensions
can additionally parse the export and private document once each and serialize
once before the mutation. These counts describe the audited call paths, not a
runtime-wide profiler of every parser used elsewhere in the application.

The browser benchmark uses multiple small models across the document, measuring
an Alt+ArrowUp reorder through the same committed-drop pipeline. The processing
interval runs from keydown capture to the next task and includes Angular work;
these are single local observations, not latency thresholds:

| YAML lines | Processing interval (ms) | Spec PUTs | Swagger render calls |
| ---------: | -----------------------: | --------: | -------------------: |
|      1,001 |                     24.1 |         1 |                    1 |
|      3,001 |                     37.2 |         1 |                    1 |
|     10,001 |                    112.7 |         1 |                    1 |

The real-pointer test also verifies zero PUTs and unchanged saved content during
the drag, then one PUT after dropping. The browser test API is mocked. It does
not run a backend worker, so actual linter job counts are **not measured** here.
Code inspection shows no direct lint trigger in drag/drop code; the existing
backend save pipeline remains responsible for scheduling accepted revisions.
There is no claim of zero server work after a valid saved change.

Parsing dominates at 20,000 lines. A future benchmark-driven optimization could
retain an AST keyed to the existing session revision, without introducing an
independent order store. No worker or dependency is justified by these samples.

## Remaining findings and proposed tickets

These findings are outside the three requested improvements. No broad Modeling
rewrite was performed. Priorities describe impact, not a claim that every
imported document currently exhibits that problem.

### P0 — Preserve unsupported Schema Object forms in ordinary form edits

**Observed in code:** the parser recognizes a fixed set of scalar string types.
OAS 3.1 type arrays, boolean schemas and some schemas with inferred object types
are not fully represented by `ModelingField`. Rebuilding an entire model catalog
through the existing form path can lose unsupported information. A targeted
reorder avoids that builder, but ordinary field edits still need a separate fix.

Acceptance criteria: round-trip true/false schemas, `type: [string, null]`,
objects without an explicit type, null examples/defaults, numeric OAS 3.1
exclusive bounds, and mixed sibling schemas; edit a neighboring supported field
without changing any of those schemas. Unsupported forms must remain opaque and
safe or receive a deliberate editor, never silent coercion.

### P0 — Validate alias-expanded cyclic objects at the form boundary

**Hypothesis requiring a dedicated fixture:** YAML aliases can create shared or
cyclic JS object graphs. Local `$ref` cycles are covered and safe, but that does
not prove arbitrary alias cycles are safe through every existing recursive
normalizer. The new reorder serializer rejects forward aliases.

Acceptance criteria: exercise cyclic/shared YAML anchors through import,
normalization, field editing and export; report unsupported cycles safely without
stack overflow or duplication. Keep `$ref` handling separate from YAML aliases.

### P1 — Expose all schema roots and simultaneous keywords consistently

**Observed:** primitive root models and several 3.1 features remain passthrough
schemas. Root model choices differ from general field choices. Simultaneous
composition/object keywords are now preserved but only the active composition is
projected in the field tree.

Acceptance criteria: define supported editing affordances per OAS version;
represent simultaneous keywords without pretending they are named properties;
retain all inactive content and provide clear read-only behavior when necessary.

### P1 — Clarify reusable components versus operation projections

**Observed:** Requests/Responses historically list operations; studio Parameters
are private payloads, and Examples had no editor. This change lists native
reusable components for ordering but does not build a new component editor.

Acceptance criteria: document the distinction in the product; add selection and
editing for reusable request/response/parameter/example components in a separate
scope; preserve ref identity and OAS 2 placement; define operation-group ordering
without a contradictory sidecar order store.

### P2 — Preserve YAML presentation across every ordinary schema edit

**Observed:** the pre-existing form rebuild/merge uses object conversion and a
full YAML dump. Comments and presentation can be lost on non-reorder edits.
Opening without edits and targeted reorder are separately protected/tested.

Acceptance criteria: targeted patch paths for normal field edits; retain comments,
anchors, flow style and neighboring key order where possible; distinguish semantic
preservation from exact text preservation in the editor behavior.

### P2 — Finish existing accessibility warnings

**Observed by lint:** four remaining existing warnings concern clickable rows, parameter
editor interactions and schema-ref-picker ARIA attributes. Reorder handles are
focusable and keyboard operable; this work does not disable those lint checks.

Acceptance criteria: all row selection interactions have keyboard equivalents,
roles and required ARIA state without nesting interactive buttons incorrectly.

### P3 — Reduce repeated parsing and catalog normalization after accepted edits

**Observed and measured:** YAML parsing is the principal cost of the new mutation
at 20,000 lines. Existing form actions additionally rebuild/normalize wider data
than a single field. Stable IDs are already available for more targeted updates.

Acceptance criteria: profile a real large import plus edits; consider caching an
AST on the existing session revision; invalidate atomically after Code Editor
changes; demonstrate lower parse counts without stale exports, extra saves or
linter/preview work during dragging. Do not add a worker without measurements.

## Verification

Final command results are recorded after implementation. Browser tests use an
isolated API fixture and real Chromium interactions; they do not prove a live
production database/S3/worker deployment.

| Check                                                                                       | Result                                                               |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm --filter @apiora/frontend test --watch=false`                                         | 534 tests, 90 files passed                                           |
| `pnpm --filter @apiora/studio-spec test`                                                    | 153 tests, 16 files passed                                           |
| `pnpm --filter @apiora/frontend test:e2e modeling-improvements.spec.ts modeling-ux.spec.ts` | 19 browser tests passed                                              |
| Frontend application, spec and E2E `tsc --noEmit`                                           | Passed                                                               |
| `pnpm --filter @apiora/studio-spec typecheck`                                               | Passed                                                               |
| `pnpm --filter @apiora/frontend lint`                                                       | Passed; 4 remaining existing accessibility warnings                  |
| `pnpm --filter @apiora/studio-spec lint`                                                    | Passed                                                               |
| Changed files Prettier check                                                                | One pre-existing modal-template formatting failure; see final review |
| `pnpm --filter @apiora/studio-spec build`                                                   | ESM, CJS and declaration builds passed                               |
| `NG_BUILD_MAX_WORKERS=2 pnpm --filter @apiora/frontend build`                               | Passed; existing bundle-size/CommonJS warnings                       |
| `git diff --check`                                                                          | Passed                                                               |

No dependency was added. No merge to main was performed.

Final UX and delivery verification (2026-12-04) is recorded in the
[final review](./modeling-final-review.md#delivery-readiness-verification--2026-12-04),
including the strengthened single-save assertion and current remote Git state.
The real-backend findings and both P0 ticket scopes are accepted; the P0 work and
save-coalescing proposal remain outside this branch. No push or merge was made.
