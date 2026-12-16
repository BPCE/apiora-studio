# Modeling — data integrity and YAML safety validation

Date: 2026-12-04. Branch: `feature/modeling-improvements`. Baseline: `6eeca3c`.
The user explicitly reopened the scope to implement the two previously deferred
P0 fixes. P1–P3 and save coalescing remain outside this work.

## Implementation and architectural boundaries

The first fix is described in the [data-integrity report](./modeling-data-integrity.md).
Its commit is `fa5beef`: imported schema/projection provenance, opaque unsupported
forms, targeted native YAML edits, reference-safe rename/deletion behavior and
native endpoint hydration. Shared graph/YAML validation primitives are included
there because source comparison itself must be bounded and non-destructive.

The second fix completes safe loading and identity handling at the workspace,
serialization and Swagger boundaries, with explicit cycle/alias tests and the
reproducible integration/benchmark evidence below. No new dependency is added.
The benchmark uses esbuild already installed by the Angular build toolchain.

Previous failures came from recursively walking cyclic objects, using JSON
serialization as a clone, flattening shared identity before projection, and
`noRefs` rebuilding partial schemas. The policy is now:

- Inspect the native YAML/object graph before adapters, cloning, recursive form
  processing or stringification. Cycles, excessive depth/expansion, non-scalar mapping keys, unsupported
  explicit tags, unsafe-integer precision and non-JSON numeric values are refused safely.
- Unsafe imported content stays byte-preserved in the session/export. Modeling
  displays an English read-only message, disables model creation and supplies an
  empty safe Swagger projection rather than feeding a cyclic graph to React.
  The Code Editor retains the original text. A rejected editor proposal leaves
  the last accepted contract unchanged and sends no PUT.
- Acyclic shared identities are retained by a guarded identity-preserving clone.
  Schemas containing an alias or a referenced anchor are read-only in Modeling;
  independent models remain editable. This deliberately forbids implicit
  change-all and implicit alias materialization. Code Editor is the explicit
  place to edit an anchor and all of its aliases or make an independent copy.
- Accepted neighboring edits patch existing YAML nodes, preserving anchor names,
  alias occurrences and semantic sharing. Forward-alias/unsafe reorder moves are
  still rejected. OpenAPI `$ref` strings are not YAML object aliases; circular
  local/external OpenAPI references remain finite leaves.
- Processing limits are explicit: depth 256, one million expanded graph values,
  and the YAML resolver's `maxAliasCount: 100`. These apply before recursive
  projection, irrespective of visual expansion. Deeper finite graphs are retained
  read-only, not truncated. Flat 20,000-line contracts remain editable.
- There is still one canonical contract. Immutable symbol provenance is not saved
  as private schema data or used to overwrite a newer session. Native YAML owns
  persistence, Code Editor, preview and export.

No backend/linter source, SHA-256 identity, ruleset cache, deduplication, revision
protocol, PostgreSQL jobs, Piscina threads, leases or publication fencing changed.
Accepted changes use the same save queue/If-Match/request identity; declined and
no-op changes never enter that queue. There is no save regrouping optimization.

## Automated verification

- 543 frontend unit tests passed (92 files), including Angular read-only and
  refused-operation component tests and targeted edit/session tests.
- 174 studio-spec tests passed (18 files), including preservation fixtures,
  native inline hydration, null/false/union/numeric constraints, schema and payload
  annotations, reference provenance and guarded recursive operations.
- 27 Chromium scenarios passed: all 19 previous regressions plus eight P0 cases.
  They cover valid fixtures for Swagger 2, OAS 3.0 and OAS 3.1; unsupported
  neighbors, reorder, read-only nodes, native schema reload/export, shared alias
  preservation, cyclic read-only loading, model deletion refusal, repeated inline
  edits after reload and rename followed by another edit.
- Total: **744 automated tests**. Browser tests run the actual Angular application
  with mocked HTTP persistence; they are separate from the real-backend results.
- A subprocess test uses a three-second timeout and 64 MiB heap for cycle/mutual
  cycle/exponential-sharing inspection. Unit cases also cover deep finite graphs,
  aliases in arrays/compositions, ordinary external/circular `$ref`s and invalid
  forward aliases.
- Frontend and E2E lint, app/unit/E2E typechecks, studio-spec typecheck/lint/build,
  and production frontend build pass. Frontend lint retains four existing
  accessibility warnings; production build retains bundle/CommonJS warnings.
- Changed-file formatting passes. The previously documented full modal-template
  Prettier issue is outside this diff and is not reformatted. `git diff --check`
  passes. The normal pre-commit hooks run without bypassing rules.

The original smoke reproduction script now asserts preservation/safe refusal:

```sh
pnpm --filter @apiora/studio-spec build
node scripts/modeling-p0-repro.mjs
node scripts/modeling-p0-repro.mjs cyclic
pnpm --filter @apiora/frontend test --watch=false
pnpm --filter @apiora/studio-spec test
pnpm --filter @apiora/frontend test:e2e modeling-improvements.spec.ts modeling-ux.spec.ts modeling-integrity.spec.ts
```

## Real backend, PostgreSQL, S3 and worker verification

The existing opt-in harness was extended, using an isolated local database,
S3 bucket, Nest API and unchanged worker/engine. Imports and independent creation
promotion work were drained before measuring edit-triggered work. Accepted
snapshots were consumed by the real Spectral worker; jobs and publication state
were checked in PostgreSQL. The sanitized [results](./modeling-p0-validation-results.json)
contain the observed counts and assertions, without credentials or connection
strings. Setup work is not counted as an edit-triggered job.

| Scenario                               |       PUTs |              New jobs |         Spectral runs |
| -------------------------------------- | ---------: | --------------------: | --------------------: |
| Single move                            |          1 |                     1 |                     1 |
| Cancelled drag                         |          0 |                     0 |                     0 |
| Same position                          |          0 |                     0 |                     0 |
| Ten rapid moves                        |          2 |                     2 |                     1 |
| Move then edit                         |          2 |                     2 |                     2 |
| Move then inverse                      |          2 |                     2 |                     1 |
| Delayed acknowledgement                |          2 |                     2 |                     1 |
| Stale browser precondition             | 1 rejected | 1 external writer job | 1 external writer run |
| OAS 3.1 move                           |          1 |                     1 |                     1 |
| Swagger 2 move                         |          1 |                     1 |                     1 |
| Integrity edit — Swagger 2             |          1 |                     1 |                     1 |
| Integrity edit — OAS 3.0               |          1 |                     1 |                     1 |
| Integrity edit — OAS 3.1               |          1 |                     1 |                     1 |
| Independent edit beside shared anchors |          1 |                     1 |                     1 |
| Refused cyclic editor proposal         |          0 |                     0 |                     0 |
| Same saveRequestId replay              |          2 |                     1 |                     1 |

All **16 real scenarios pass**. Scheduler timing can change whether an obsolete
job runs before being superseded; these are measurements, not fixed counts for
all future runs. The stale browser PUT receives 412 and creates no job itself.
Replaying the same request identity returns the same acknowledgement and adds
exactly one revision. No pipeline behavior was bypassed or changed.

For the three P0 version fixtures and the shared-anchor fixture, before/after
comparisons prove unrelated public subtrees unchanged; canonical, persisted and
export documents agree. Actual Code Editor text, downloaded files and Swagger
UI's effective `specJson` agree with the session. Model/field IDs and selection
are retained. The cycle proposal is tested against an already valid real project;
legacy cyclic loading is separately demonstrated by the browser fixture. This
is not a claim that every cyclic input is accepted by backend import validation.

Diagnostic publication is tied to the latest revision and existing coordinates
match its YAML. One pre-existing limitation was measured: expanded alias paths
`Home/properties/city` and `Work/properties/city` have no line/column from the
current linter. The test verifies this absence exists before the edit and remains
unchanged; it does not invent a position or claim to fix the linter.

Reproduce using the existing local configuration (never commit private state):

```sh
node scripts/modeling-review-environment.mjs start
node scripts/modeling-review-live.mjs /tmp/apiora-modeling-review-<id>/state.json
node scripts/modeling-review-environment.mjs stop /tmp/apiora-modeling-review-<id>
```

The harness keeps its private state at mode 0600 under a 0700 directory. Raw
logs, traces, tokens, database contents, screenshots and downloads stay outside
Git; only sanitized results are included. The temporary API/worker/database and
bucket are removed after evidence collection.

## Performance comparison

Node 24.15.0, local machine; two warmups and ten measured samples, medians in ms.
The published baseline `6eeca3c` is bundled from Git without changing the branch.
The edit measurement compares schema serialization/session mutation layers;
it excludes projection creation, UI rendering, network and Spectral time on both
sides. The old edit path is faster but fails the unsupported-schema invariants.

|  Lines | Drop before | Drop after | Edit before | Conservative edit after | New projection |
| -----: | ----------: | ---------: | ----------: | ----------------------: | -------------: |
|  1,002 |        7.00 |       6.53 |        5.61 |                   11.31 |           2.46 |
|  3,000 |       19.66 |      22.40 |       14.99 |                   35.98 |           6.97 |
| 10,002 |       87.91 |     107.26 |       46.01 |                  152.11 |          22.94 |
| 20,001 |      266.32 |     328.18 |       92.92 |                  419.52 |          48.33 |

At 20,001 lines the added guarded drop cost is about 62 ms (+23%), and the
conservative edit adds about 327 ms (roughly 4.5 times the previous unsafe session
mutation layer). This is a material latency regression, explicitly retained as a
known limitation rather than hidden behind a worker/cache/linter optimization.
The implementation avoids repeated native AST lookup for unchanged subtrees and
reuses the parsed source for its safety check. Further optimization needs a
separate measured ticket; no P1–P3 or coalescing work is implemented here.

The actual browser reorder benchmark now also reaches 20,001 lines. It still
observes one PUT and one Swagger render per committed move, with no parsing,
saving or linting during pointer movement. Fresh browser processing intervals were approximately 25/40/110/251 ms at
1,001/3,001/10,001/20,001 lines. The previous 1k/3k/10k browser figures remain in
the earlier report; raw fresh figures are logged as `MODELING_DROP_BENCHMARK` by
the regression suite. These are local observations,
not production latency guarantees.

```sh
node scripts/benchmark-modeling-integrity.mjs
# Requires the baseline Git object and built studio-spec; override with MODELING_BENCHMARK_BASE.
# The previous benchmark-modeling-order.mts command delegates to this extended comparison.
```

## Limits and delivery

The visual editor remains a partial schema editor. Unsupported/scoped/shared
structures must be edited in Code Editor; whole schemas containing shared YAML
nodes are conservatively read-only. Extremely deep/excessively expanded graphs
are preserved but not projected or previewed. This does not claim general
protection against arbitrarily large network payloads before parsing.

Whitespace/quote style can normalize on accepted serialization. Semantic and
comment/anchor guarantees are checked independently; exact whole-file byte
preservation is guaranteed for refused/no-op operations, not accepted edits.
The linter's existing missing alias coordinates remain unchanged.

Two local commits implement the requested scope. No push, merge, history rewrite,
release, linter change or save-coalescing implementation is authorized/performed
by this follow-up. Prior reports describe historical checkpoints; the two P0
tickets now point to this implementation and evidence.

## Changed-file manifest

Paths are relative to the repository root and include both P0 commits. No backend,
linter or persistence-worker source appears in this list.

- `apps/frontend/e2e/modeling-improvements.spec.ts`
- `apps/frontend/e2e/modeling-integrity.spec.ts`
- `apps/frontend/src/app/features/projects/components/modeling-explorer/modeling-explorer.component.html`
- `apps/frontend/src/app/features/projects/components/modeling-explorer/modeling-explorer.component.ts`
- `apps/frontend/src/app/features/projects/components/modeling-field-detail-modal/modeling-field-detail-modal.service.ts`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-field-row.component.html`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-field-row.component.ts`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-fields-tree.component.html`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-fields-tree.component.spec.ts`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-fields-tree.component.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-actions.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-detail-modal.util.spec.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-display.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-edit.util.spec.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-edit.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-models.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-order.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-reconcile.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-session.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling.page.html`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling.page.ts`
- `apps/frontend/src/app/features/projects/utils/load-project-workspace.util.ts`
- `apps/frontend/src/app/features/projects/utils/modeling-yaml-order.ts`
- `apps/frontend/src/app/features/projects/utils/modeling-yaml-safety.spec.ts`
- `apps/frontend/src/app/features/projects/utils/modeling-yaml-safety.ts`
- `apps/frontend/src/app/features/projects/utils/project-spec-session.parse.ts`
- `apps/frontend/src/app/features/projects/utils/project-spec-session.write.ts`
- `docs/tickets/modeling-p0-preserve-unsupported-schemas.md`
- `docs/tickets/modeling-p0-safe-yaml-aliases.md`
- `docs/validation/README.md`
- `docs/validation/modeling-audit.md`
- `docs/validation/modeling-data-integrity.md`
- `docs/validation/modeling-final-review.md`
- `docs/validation/modeling-p0-validation-results.json`
- `docs/validation/modeling-p0-validation.md`
- `packages/studio-spec/src/info.ts`
- `packages/studio-spec/src/modeling-endpoint-schema.ts`
- `packages/studio-spec/src/modeling-endpoint-schemas.ts`
- `packages/studio-spec/src/modeling-form.ts`
- `packages/studio-spec/src/modeling-graph-safety.spec.ts`
- `packages/studio-spec/src/modeling-graph-safety.ts`
- `packages/studio-spec/src/modeling-integrity.spec.ts`
- `packages/studio-spec/src/modeling-journey.spec.ts`
- `packages/studio-spec/src/modeling-request-bodies.ts`
- `packages/studio-spec/src/modeling-responses.ts`
- `packages/studio-spec/src/modeling-schema-build.ts`
- `packages/studio-spec/src/modeling-schema-parse.ts`
- `packages/studio-spec/src/modeling-schema-ref.spec.ts`
- `packages/studio-spec/src/modeling-schema-ref.ts`
- `packages/studio-spec/src/modeling-schema-reference-paths.ts`
- `packages/studio-spec/src/modeling-schema-source.ts`
- `packages/studio-spec/src/modeling-types.ts`
- `packages/studio-spec/src/modeling.ts`
- `packages/studio-spec/src/openapi-key-order.spec.ts`
- `packages/studio-spec/src/openapi-key-order.ts`
- `packages/studio-spec/src/snapshots.ts`
- `packages/studio-spec/src/spec-record.ts`
- `scripts/benchmark-modeling-integrity.mjs`
- `scripts/benchmark-modeling-order.mts`
- `scripts/modeling-p0-repro.mjs`
- `scripts/modeling-review-live.mjs`
