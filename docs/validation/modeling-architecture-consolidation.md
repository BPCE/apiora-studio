# Modeling architecture consolidation

Date: 2026-12-07. Branch: `feature/modeling-improvements`.
Baseline: `c8eb766` (the two data-integrity/YAML-safety P0 commits).
This report supersedes the earlier prohibition on save coalescing for the explicitly
expanded scope. Backend lint identity, queueing and publication remain unchanged.

## Phase 1 — integrity foundation

The existing commits `fa5beef` and `c8eb766` remain intact. See
[the P0 report](./modeling-p0-validation.md) for root causes, limitations and the
744 automated/16 real-backend results at that checkpoint. These are historical
results, not a claim that the expanded implementation has already passed them.

## Phase 2 — targeted native mutations

The reusable, framework-independent layer now lives in `@apiora/studio-spec`:
`modeling-yaml-edit`, `modeling-yaml-order`, `modeling-yaml-paths` and
`modeling-yaml-safety`. The package owns patching, native path selection, insertion,
ordering, protected alias paths and deliberate reference updates. Angular owns
session publication, selection, expansion and form signals. Compatibility barrels
only re-export the package implementation; they contain no competing algorithm.

The `yaml` runtime dependency is promoted from the existing frontend dependency,
at the same locked 2.9.0 version, because AST mutation is now a package concern.
There is no new parser/version in the workspace. It remains external in tsup.

The operation audit covers property creation, deletion, rename, type/constraint/
annotation changes, references, arrays, compositions, model insertion/rename/delete
and reorder. Ordinary form projections still provide desired schema values;
only explicitly owned native paths are patched. Full form builders are retained
where other journey pages/import/export still use them. They are not a second
Modeling persistence path. A future direct command projection is not invented here.

Native lifecycle tests cover Swagger 2, OAS 3.0 and 3.1, preserving unsupported
neighbors, comments and schema extensions. Existing frontend/reference/alias and
browser coverage remains applicable. Reordering tests moved to the owning package.

Reproduce the instrumented measurements (including 50,000 lines) with:

```sh
node --expose-gc scripts/benchmark-modeling-architecture.mjs
```

The script bundles the baseline from Git without changing the checkout. It counts
native AST parses and independently measures parsing, a leaf mutation and YAML
serialization; warm edits are consecutive local drafts. Heap values are retained
process heap deltas after optional GC, not total browser RSS. All assertions compare
the final semantic document. Phase-specific results and final limitations follow
as the remaining phases are verified.

## Phase 3 — local-draft-bound AST

Measurements confirm that AST parsing dominates large-document edits. The session
now lazily retains one active project's `ModelingYamlDocument`, tied to the exact
session entry identity and persisted source string. Backend ETags are never cache
keys. `set` (server hydration, imports, Code Editor, conflict resolution) invalidates
it; `clear` removes it. Changing active projects evicts the previous AST while
retaining its canonical session draft; leaving Modeling explicitly releases it.

Each mutation works on an isolated AST copy and publishes the AST, native document,
export YAML and persisted YAML together after validation/serialization. Compare-and-
set rejects a transaction based on an older local entry. Failed/no-op operations
leave the original entry and AST untouched. An older HTTP acknowledgement still
uses the existing local-generation fence and cannot replace a newer draft/AST.

Ordinary Modeling edits now construct a native object proposal for the selected
schema only. Untouched model schemas come from the canonical document, not their
forms. Endpoint proposals copy only path ancestors; parameter studio payloads stay
private. The mutation engine accepts these objects without serializing and parsing
a complete form-built candidate. Other journey builders remain for their actual
consumers and exports. The AST is derived, never independently authoritative.

The deliberate cost is one transaction AST clone and retained native node metadata.
No recursive JS contract clone, Web Worker, backend cache or save protocol change
is introduced. Cold edits can be slower and retained heap is higher; warm local
edits eliminate source AST parsing. Numerical results are recorded below.

### Measured phase 2/3 results

Raw sanitized medians are retained in `modeling-architecture-benchmarks.json`.
Five measured iterations follow a warm-up; milliseconds exclude UI rendering,
network/Spectral and construction of the selected form projection. Standalone
parse/leaf-mutation/serialization timings are measured independently, not summed
as if they were production phase instrumentation.

| Lines | Phase 2 warm | Phase 3 warm | Phase 2 cold | Phase 3 cold | Phase 3 retained heap |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,001 | 14.02 | 7.02 | 16.62 | 18.47 | 0.53 MiB |
| 3,002 | 37.93 | 17.03 | 49.42 | 53.94 | 1.46 MiB |
| 10,001 | 149.73 | 53.03 | 161.81 | 213.87 | 4.82 MiB |
| 20,000 | 398.38 | 104.82 | 429.32 | 616.69 | 9.64 MiB |
| 50,000 | 1,974.56 | 268.55 | 1,640.67 | 2,732.67 | 23.94 MiB |

Warm native source AST parsing falls from one to zero per edit. There remains one
cold source parse and a transaction AST clone per effective operation. JS proposal
objects avoid candidate YAML parsing on the ordinary Modeling path; compatibility
callers supplying YAML still parse their candidate. This is not a claim that
hydration, Code Editor or Swagger performs no parsing.

At 20k lines the warm layer improves by about 74%; at 50k by about 86%. Conversely,
cold layer latency rises by about 44%/67% at those sizes. Retained heap at 20k rises
from about 2.21 to 9.64 MiB, and at 50k from about 5.12 to 23.94 MiB. This tradeoff
supports lazy retention for successive edits, with eviction on project switch and
release on leaving Modeling. A 50k cold edit can still block the main thread for
seconds. There is no claim of uninterrupted 60 fps editing at this size.

Phase 2 checkpoint: 537 frontend unit tests, 184 studio-spec tests and 27 browser
scenarios passed; lint/types passed. Phase 3 adds four session lifecycle tests and
one native projection ownership test (541 frontend / 185 studio-spec tests).
The existing ordered-save pipeline was remeasured against the isolated real API:
single move 1 PUT/1 job/1 run; ten rapid moves 2/2/1; move+edit 2/2/1;
move+inverse 2/2/1; late acknowledgement 2/2/2. A stale precondition produces one
rejected browser PUT and the external writer's separate accepted revision/job/run.
These are observed scheduling counts, not fixed protocol guarantees.

## Phase 4 — bounded save coalescing

Modeling opts into one shared notification scheduler for ordinary edits, Code Editor
commits and drops: 600 ms quiet time, maximum 2,500 ms scheduling delay during
continuous activity. The existing 600 ms form behavior remains the starting point;
250/600/1,000 ms windows are covered by deterministic burst tests. The measured
600 ms policy collapses all nine real 10/50/100-change bursts while retaining the
previous form timing. It does not impose a new debounce on other journey pages.

There is one serialized PUT queue (`concatMap`), not a second payload queue. The
scheduler only signals that the live session should be saved. The queue still
resolves the latest session at dispatch, uses the existing ProjectsService
If-Match/request identity/retry protocol, and skips acknowledged raw bytes. The
2.5 s bound is a scheduling bound; a slow in-flight request or offline network
cannot be given a false persistence deadline.

- An in-flight save completes normally. Its acknowledgement updates the server
  baseline, but the existing local-generation fence prevents it from restoring an
  older draft, projection or AST. Later queued work resolves the newest draft.
- Restoring the acknowledged bytes before dispatch cancels the pending window.
  An inverse while a request is in flight must still schedule the restored state;
  comparing only against the old acknowledgement would lose that inverse.
- Navigation flushes the window and waits for the existing queue before component
  teardown. After ten seconds of a stalled request, or an explicit failure, the
  user can cancel leaving or explicitly accept the unsaved-draft warning.
- Same-route project switches flush through the route guard, release the old AST,
  load the new project and fence late load/step acknowledgements by project ID.
- Export flushes pending persistence and downloads the current local contract.
  Download success never claims that the concurrent PUT is durable.
- A root-session acknowledgement marker survives page recreation, so a retained
  dirty draft is not accidentally marked saved on re-entry. This is sync metadata,
  not another canonical document. Explicit session clearing also clears it.
- Teardown cancels scheduler timers. `beforeunload` warns for pending, in-flight or
  dirty state. Drafts are retained in the current browser session; there is no new
  localStorage store and no promise of recovery after browser/process termination.
  Native prompts are subject to browser restrictions; an async close is never
  treated as a durable write.

```mermaid
flowchart LR
  M[Selected Modeling projection] --> T[Isolated native AST transaction]
  S[Canonical session and exact local identity] --> T
  T -->|Atomic compare-and-set| S
  C[Valid Code Editor write] -->|Invalidate derived AST| S
  S --> W[600 ms quiet / 2500 ms maximum scheduling window]
  W --> Q[Existing serialized save queue]
  Q -->|If-Match and stable retry identity| B[Immutable backend revision]
  B --> L[Unmodified lint pipeline]
```

### Real burst comparison

Counts are **HTTP PUTs / created jobs / actual Spectral runs**, measured after
project-creation promotion drains. The before checkpoint is `5de37ca`; added
latency delays forwarding PUTs to the unchanged real backend. Both sides preserve
the final intended schema and all unrelated subtrees. Each after case persists
one revision and refreshes Swagger once. Scheduling-dependent before counts are
observations, not contractual limits.

| Changes | Added PUT latency | Before | After |
| ---: | ---: | ---: | ---: |
| 10 | 0 ms | 4 / 4 / 2 | 1 / 1 / 1 |
| 10 | 200 ms | 2 / 2 / 1 | 1 / 1 / 1 |
| 10 | 800 ms | 2 / 2 / 2 | 1 / 1 / 1 |
| 50 | 0 ms | 25 / 25 / 2 | 1 / 1 / 1 |
| 50 | 200 ms | 4 / 4 / 2 | 1 / 1 / 1 |
| 50 | 800 ms | 2 / 2 / 2 | 1 / 1 / 1 |
| 100 | 0 ms | 50 / 50 / 17 | 1 / 1 / 1 |
| 100 | 200 ms | 7 / 7 / 3 | 1 / 1 / 1 |
| 100 | 800 ms | 3 / 3 / 2 | 1 / 1 / 1 |

The 17 final real-backend scenarios also pass: single/cancelled/unchanged drop,
rapid reorders, reorder+edit, inverse, late acknowledgement, lost-ack retry,
external-writer 412, OAS 2/3.0/3.1, unsupported-schema neighbors, shared aliases,
refused cyclic proposal and idempotent request replay. Two PUTs after a lost
acknowledgement create one revision/job/run with the same request ID. Late-ack
inverse produces two deliberate accepted revisions, with only the final draft
published as current. Every refusal/cancellation/unchanged drop produces zero jobs.
Some inverse/reorder fixtures serialize to different YAML bytes even after native
order is restored; those final bytes use the ordinary lint pipeline, never a
semantic-hash bypass. Exact-byte inverse cases produce no save (unit/browser tests).

The measurements assert native/canonical/export/persisted/Swagger coherence,
unchanged subtrees, model/field identities and expansion, publication revision and
positioned diagnostics. Shared-alias diagnostics missing positions before an edit
remain the documented pre-existing limitation; the linter is not modified.
Sanitized evidence is in `modeling-architecture-pipeline-results.json`; raw API,
trace and private session data remain outside Git in the isolated review folder.

### Final operation counters and browser blocking

`finalCounters` in `modeling-architecture-benchmarks.json` instruments both YAML
libraries and the native Document API (three measured iterations after warm-up).
Across all five sizes, a warm edit changes:

| Work per edit | Before (`c8eb766`) | After |
| --- | ---: | ---: |
| Full native source AST parses | 1 | 0 |
| Candidate YAML loads | 1 | 0 |
| Full AST-to-JS conversions (including validation) | 4 | 4 |
| Transaction AST clones | 0 | 1 |
| Native serializations | 1 | 1 |

Cold edits still perform one source parse and five AST-to-JS conversions. We do
not claim that retaining an AST removes every full projection/conversion: safety
checks and final publication still traverse the complete document. Replacing
transaction copies with mutable rollback logs was rejected here because it would
increase integrity/alias risk without demonstrated need. Form proposal generation
now rebuilds only the selected schema; untouched native neighbors keep identity.

The actual browser drop probe (cold draft) observed approximately
27/47/137/290/1,072 ms at 1k/3k/10k/20k/50k lines, with one save and one Swagger
render per committed move. These intervals include synchronous handler work and
waiting for a zero-delay timer; they are not isolated CPU samples or production
SLAs. The 50k case is supported but still visibly blocks on a cold edit. Current
instrumented warm edit medians at 20k/50k are about 105/265 ms; retained heap is
about 9.65/23.94 MiB. See all cold, warm, parsing, mutation and serialization values
in the machine-readable report.

The initial global build detected that a runtime YAML import in the root session
service pulled the parser into the initial bundle. The final design keeps only
AST types/storage in that service and supplies the constructor from the lazy
Modeling feature. The final production initial bundle is approximately 1.19 MB
and passes the existing 1.20 MB error budget. No budget or linter configuration was
relaxed; existing warning budgets/CommonJS warnings remain.

## Final validation and known failures

| Check | Result |
| --- | --- |
| Frontend unit/component | 555 passed |
| studio-spec | 185 passed |
| Other workspace library tests | 167 passed |
| Backend unit | 176 passed |
| Worker/linter unit | 31 passed |
| Backend isolated PostgreSQL/S3 integration | 85 passed |
| Worker isolated PostgreSQL/S3 integration | 38 passed |
| Backend E2E | 70 passed after isolated reference reproduction and contract-test alignment |
| Full frontend browser suite | 54 passed, zero failed or ignored after fixture alignment |
| Opt-in diagnostics browser cases | Included in the 54 cases using real isolated sessions (5 and 1,000 diagnostics) |
| Final focused Modeling browser suite | 32 passed |
| Workspace build | 16 tasks passed, including frontend/backend/docs/Storybook |
| Workspace lint / typecheck | Passed, including unchanged accessibility warnings |
| Frontend app/spec/E2E TypeScript | Passed |
| Changed-source formatting / diff check | Passed; normal commit hooks enabled |

The six lint-contract test failures from the architectural checkpoint were then
reproduced on `6eeca3c` in a detached worktree under Node 24.15.0. Corrected tests
pass on that same reference as well as on this branch. Backend assertions now read
bounded diagnostics from the advertised publication and reject stale publication
queries; frontend fixtures validate running/failed/stale/current transitions using
the required summary fields and separate diagnostics. Isolated negative HTTP
response controls still fail as expected. No production linter code changed.

The full final workspace result is **1,361 passed, 0 failed, 0 ignored**, including
backend/worker unit, integration and E2E suites and both opt-in diagnostics browser
cases. See the [test-alignment report](./lint-contract-test-alignment.md) and its
machine-readable results for the reference evidence, exact counts, commands and
unchanged bundle budget. An initial browser run interrupted by a concurrent-build
reload was rerun on a stable server with all 54 cases passing. Historical phase
checkpoints elsewhere in this report retain their original counts.

The earlier modal-template full-file Prettier defect remains documented in the P0
report and outside this diff. No unrelated formatting sweep, hash/cache/worker
optimization, lint suppression or rule change is included.

## Delivery boundaries

The P0 commits remain intact. Centralization is `0c51f47`; AST reuse is `5de37ca`.
The final coalescing commit also contains the lazy-construction build correction,
reproducible before/after pipeline probes and this final engineering evidence.
All commits are local pending final review. No push, merge, force push or release.


The review database/bucket and API/worker processes were removed after validation;
the dedicated frontend server was stopped. Existing development data was not used
for test imports. `origin/main` was fetched at `1bc1bb3` (release 0.31.0); a virtual
Git tree merge is checked without creating a merge commit or rewriting history.
The remote feature head remains `6eeca3c` until final push authorization.

## Changed-file manifest (architecture phases)

- `apps/frontend/e2e/fixtures/project.ts`
- `apps/frontend/e2e/modeling-improvements.spec.ts`
- `apps/frontend/e2e/modeling-save-coalescing.spec.ts`
- `apps/frontend/src/app/features/projects/guards/modeling-unsaved-changes.guard.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-edit.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-export.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-order.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-session.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling.page.ts`
- `apps/frontend/src/app/features/projects/projects.routes.ts`
- `apps/frontend/src/app/features/projects/services/project-spec-session.service.spec.ts`
- `apps/frontend/src/app/features/projects/services/project-spec-session.service.ts`
- `apps/frontend/src/app/features/projects/utils/modeling-yaml-order.ts`
- `apps/frontend/src/app/features/projects/utils/modeling-yaml-safety.ts`
- `apps/frontend/src/app/features/projects/utils/project-spec-persist.host.spec.ts`
- `apps/frontend/src/app/features/projects/utils/project-spec-persist.host.ts`
- `apps/frontend/src/app/features/projects/utils/project-spec-save.queue.ts`
- `apps/frontend/src/app/features/projects/utils/project-spec-save.scheduler.spec.ts`
- `apps/frontend/src/app/features/projects/utils/project-spec-save.scheduler.ts`
- `docs/architecture/11-studio-spec-session.md`
- `docs/tickets/modeling-save-coalescing-optimization.md`
- `docs/validation/README.md`
- `docs/validation/modeling-architecture-benchmarks.json`
- `docs/validation/modeling-architecture-consolidation.md`
- `docs/validation/modeling-architecture-pipeline-results.json`
- `packages/studio-spec/README.md`
- `packages/studio-spec/package.json`
- `packages/studio-spec/src/index.ts`
- `packages/studio-spec/src/modeling-edit-projection.spec.ts`
- `packages/studio-spec/src/modeling-edit-projection.ts`
- `packages/studio-spec/src/modeling-yaml-document.ts`
- `packages/studio-spec/src/modeling-yaml-edit.spec.ts`
- `packages/studio-spec/src/modeling-yaml-edit.ts`
- `packages/studio-spec/src/modeling-yaml-order.spec.ts`
- `packages/studio-spec/src/modeling-yaml-order.ts`
- `packages/studio-spec/src/modeling-yaml-paths.ts`
- `packages/studio-spec/src/modeling-yaml-safety.ts`
- `packages/studio-spec/tsup.config.ts`
- `pnpm-lock.yaml`
- `scripts/benchmark-modeling-architecture.mjs`
- `scripts/modeling-review-live.mjs`

## YAML and AST consolidation — 2026-12-15

This section records a separate engineering review on `feature/yaml-ast-consolidation`,
starting from `526f5f3` (main, including the Babel and gRPC dependency updates).
Earlier sections remain historical evidence. No staging, commit, push, PR or release
is part of this review. The changes do not modify HTTP contracts, infrastructure,
versioning, lint identity, queueing, result reuse or publication fencing.

### Audit and verified findings

| Finding | Evidence and decision |
| --- | --- |
| Two complete parses in `checkOpenApi` | Confirmed: `parseDocument(content)` followed by `parse(content)`. Reuse `doc.toJS()` and pass the same AST to structural checks. Source tokens are not consumed by this API; native ranges remain available without `keepSourceTokens`. |
| YAML positions can escape a subtree | Confirmed before correction: `#/components/schemas/Customer/properties/name` incorrectly matched the neighboring Account's name (zero-based line 6 instead of Customer's line 2). The reproduction is retained in the local test source; no Git commit was made. |
| Line/indentation scanning is sufficient for all YAML | Refuted: it drops empty pointer segments and cannot reliably locate nested sequences, quoted escapes or flow collections. Replace it with AST map/sequence navigation and source offsets. |
| One AST parse per diagnostic is necessary | Refuted. One source-bound resolver serves the entire batch. Structural checks reuse their existing document. Precise non-root Spectral ranges and empty batches do not trigger parsing. Style checks and OAS Check enrichment construct the resolver lazily once. |
| A removed/added schema pair proves a rename | Refuted by a failing test: removing Customer and adding an unrelated Account rewrote Consumer's `$ref` and mutated the caller's proposal. Require an explicit `{ kind: 'model', rename: { from, to } }` matching the actual catalog change. Equal schemas also require intention. |
| Modeling needs two pre-patch `toJS()` conversions | Refuted. Maintain the private native-value projection during an explicit rename and reuse it for patch comparisons. One conversion per successful edit is removed. |
| A single YAML library is behaviorally interchangeable | Refuted by local runtime probes below. Keep both libraries and their existing schemas. |
| All repeated traversals are dispensable | Refuted. Candidate graph checks, protected alias checks, transaction cloning, final graph/alias inspection and serializer alias-order verification enforce different guarantees. They remain. |

The initial reproductions failed before implementation. Their assertions remain in
`packages/oas-diagnostics/src/yaml-line-for-pointer.spec.ts` and
`packages/studio-spec/src/modeling-yaml-edit.spec.ts`. The tests were not weakened
or replaced with snapshots of incorrect output.

### Parsing, conversion and serialization inventory

| Path | Current responsibility and remaining work |
| --- | --- |
| `oas-parser/check-openapi.ts` | Editor syntax/structure: one native YAML parse and conversion, existing syntax-error priority. Structural positions reuse this AST. |
| `oas-parser/parseProjectSpecYaml` in the same file | Backend admission already parsed once. Keep its direct `parse` path and error handling. `SaveProjectSpecUseCase` consumes its parsed document for admission metadata. |
| `oas-parser/parse-info-fields.ts`, `update-info-title.ts` | Independent public operations for metadata extraction/update; parse the supplied string once. No global document cache is introduced. |
| `oas-diagnostics/{yaml-position-resolver,attach-positions}.ts` | One AST/line index per batch needing fallback positions; native map indexes are local to that resolver. No JS conversion or external resource resolution. |
| `oas-check/{check-openapi-with-ruleset,style-checks}.ts` | Structural validation owns its parse. Style positions are a separate lazily parsed batch when required; an AST is not added to the existing public result shape just to expose internal parser state. |
| `studio-spec/yaml.ts`, `oas-diff/diff-openapi.ts` | Call the shared parser, benefiting from its single-pass conversion. |
| `studio-spec/snapshots.ts` | Snapshot hydration still invokes multiple adapters: initial CORE graph check, identity/extras, needs/endpoints and three Modeling extension adapters. The benchmark counts these loads. Some use DEFAULT and others CORE; replacing all with one shared value would change conversion semantics. Deferred to a schema-compatibility migration. |
| `studio-spec/info.ts` | CORE parsing, document/extension assembly and `js-yaml.dump` with `noRefs`; noRefs remains behind existing graph safety. |
| `studio-spec/{needs,paths,security,endpoints-parse,modeling-parameters}.ts` | Existing DEFAULT-schema parsing in independent form adapters. Paths also exposes a parsed-object adapter. |
| `studio-spec/{modeling-request-bodies,modeling-responses}.ts` | Existing CORE-schema parsing of private extension payloads. |
| `studio-spec/import-openapi.ts` | Existing DEFAULT import, graph checks and normalized dump. This is intentionally distinct from preserving native YAML nodes in Modeling. |
| `studio-spec/modeling-yaml-{document,paths,order,edit,safety}.ts` | Exact-source snapshot, isolated AST clone, targeted mutation, protected alias checks, serialization and final validation. `mergeModelingStudioYaml` can parse two sources when studio metadata must be merged; the identical-source fast path remains. |
| `studio-spec/modeling-schema-{source,parse,build}.ts` | Native schema/projection comparison and form conversions. `JSON.stringify` comparisons remain where they identify semantic field changes or retain unsupported source fields. |
| `oas-spectral/lint-openapi.ts` | Spectral owns its independent analysis parse. Range mapping retains precise positions; batch fallback parses at most once only if needed. No resolver, ruleset cache, worker or lint-result cache change. |
| `oas-spectral/expand-missing-operation-id-diagnostics.ts` | Additional parse only on a particular degraded Spectral runtime-error path, to enumerate missing operation IDs. Retained: moving a parsed Spectral document across this error boundary would require a separate compatibility change. |
| `oas-spectral/ruleset-bundle.ts` | Ruleset YAML and JS dependency analysis, distinct from contract parsing. Untouched. |
| Frontend `project-spec-session.{parse,hydrate,merge}.ts` | CORE preview parsing and existing form dumps/locked merges. Source identity, revision fencing, invalid-draft behavior and persisted acknowledgements remain unchanged. |
| Frontend `project-modeling-{actions,session,edit}.util.ts` and page | Pass explicit rename intention synchronously through projection to the domain transaction. No persistent pending-rename flag or asynchronous intent cache. Publication still compares the expected session entry. |
| Backend get/import/metadata helpers; linter `worker.ts` | YAML-to-JSON downloads, import normalization, independent metadata access and admission/reference checks remain separate operations. The worker's reference guard and Spectral execution are unchanged. |

The checked-in editor uses Ace (`openapi-yaml-editor.component.ts` and its loader).
The audited frontend/package sources contain no Monaco integration. No editor or
worker resource configuration is changed by this work.

### Position and mutation decisions

The resolver accepts RFC 6901 plain pointers or URI fragments, preserves empty
segments, decodes `~0`/`~1`, distinguishes numeric map keys from sequence indexes,
and uses native key/item ranges. Flow collections and CRLF input retain source-line
mapping. Missing descendants fall back to their deepest existing parent; a missing
root property returns null. Invalid or incomplete documents use available nodes
best effort, without `toJS()` or alias expansion. Duplicate keys select the first
source occurrence. A second YAML document is not used to invent a position in the
first. Invalid pointer escapes return null.

Value aliases follow native targets with cycle protection, including finite paths
through recursive aliases. Anchored scalar mapping keys resolve at the alias key
occurrence, not the anchor definition. Local OpenAPI references are followed only when direct descent
fails, with visited-reference protection. External `$ref` values stay opaque. No
HTTP, filesystem fetch, remote resolver or new network destination is introduced.
Precise Spectral ranges remain authoritative, including inline value columns.

An explicit model rename preserves its native pair, key location/order, comments
and unsupported neighbors. Existing schema-reference traversal excludes annotations,
example payloads, extension data and external `$id` scopes. Reuse the existing
`renameModelingSchemaRef` helper, including literal replacement for `$` characters.
A mismatched/stale rename refuses the transaction. No-op/failure leaves the source
snapshot untouched. A rename copies only JS proposal ancestors containing references before updating
them; opaque values and untouched branches retain their identity. Ordinary edits
do not copy the full JS contract. The native transaction
clone and the final invariants remain mandatory.

The first non-mutating proposal implementation rewrote some references twice and
regressed rename performance (about 4.9 seconds at 50,000 lines in the screening
run). That implementation was rejected. The final implementation normalizes only
a private rename proposal before patch comparisons, preserving one native rewrite
per existing reference. Final build validation also excluded the browser/Node-specific
`structuredClone` global from the framework-independent library: a focused copy-on-write
proposal operation preserves opaque values and compiles with its existing ES2022 types. Final measurements below supersede that screening run.

### Library governance probes

The same local inputs were evaluated with the installed `yaml` and both `js-yaml`
schemas; results are retained in the benchmark evidence.

| Input | `yaml` default | `js-yaml` DEFAULT | `js-yaml` CORE |
| --- | --- | --- | --- |
| Plain `2026-12-15` | String | Date | String |
| YAML merge key `<<` | Literal map entry | Expanded merge | Literal map entry |
| `%YAML 1.1` with `yes` | Boolean true | String | String |
| Explicit `!!set` | Set | Plain object | Rejected |

Shared aliases and recursive aliases are also actual graph identities, not OpenAPI
reference strings. The parser parity suite compares the new syntax path against
a frozen copy of the old two-pass implementation for empty/scalar roots, malformed
collections, duplicates, multiple documents, unresolved/shared/recursive aliases,
expansion limits, YAML 1.1 conversions and explicit tags. A global migration or
shared CORE object for DEFAULT consumers is not justified by these results.

### Measurement protocol

The benchmark source is `scripts/benchmark-yaml-ast.mjs`. It bundles historical
package sources from Git and current sources into the same local runtime without
changing the checkout. Synthetic OAS 3.1 contracts contain exactly 1,000, 3,000,
10,000, 20,000 and 50,000 lines, many named schemas and local references. SHA-256
identifies every input. The batch contains 1,000 diagnostics distributed over the
full schema catalog. Warm edits reuse a snapshot bound to the exact source; three
successive edits publish each resulting snapshot. Rename rewrites real consumers.
Every edit is checked against its intended semantic document. Shared alias edits,
syntax errors, multiple documents and cyclic refusal have additional assertions.

Phases separately measure hydration, AST opening, syntax/structural checks, batch
positions, AST clone, a reference full-JS clone, `toJS`, JSON comparisons, inspection,
targeted mutation, serialization and final invariants; end-to-end cases measure
warm edits, successive edits, rename and reorder. Candidate construction and result
assertions are included in end-to-end timings, not in isolated phase measurements.
Counters track native parses, js-yaml loads, AST clones/conversions/serializations,
YAML safety inspections, graph checks and schema-reference traversals. They do not
claim to count every internal parser/serializer visit.

Two warmups precede seven measured samples. Explicit GC precedes each Node sample;
GC/JIT remain sources of variance. CPU is process CPU time, heap/RSS deltas are
before/after operation samples, and max RSS is the largest sampled RSS for that
operation, not an instrumented peak or retained browser heap. RSS is affected by
allocator history. P95 is the empirical nearest-rank statistic; with seven samples
it is the maximum and is not a robust production-tail estimate. Node and Chromium
results must not be compared as equivalent runtimes.

Browser probes use native browser YAML builds in a blank Chromium page with offline
networking and a closed loopback proxy. A queued timer measures main-thread delay
caused by synchronous syntax validation and warm mutation. This measures library
blocking, not full UI interaction latency or rendering. It does not imply a new
worker or a background scheduling change.

Reproduce the Node and browser campaigns **sequentially**, without concurrent builds
or tests, using the same installed dependencies:

```sh
YAML_BENCHMARK_BASE=526f5f3 YAML_BENCHMARK_SAMPLES=7 \
  YAML_BENCHMARK_OUTPUT=/tmp/apiora-yaml-node.json \
  node --expose-gc scripts/benchmark-yaml-ast.mjs

YAML_BENCHMARK_BASE=526f5f3 YAML_BENCHMARK_SAMPLES=7 \
  YAML_BENCHMARK_SKIP_MATRIX=1 YAML_BENCHMARK_BROWSER=1 \
  YAML_BENCHMARK_OUTPUT=/tmp/apiora-yaml-browser.json \
  node --expose-gc scripts/benchmark-yaml-ast.mjs
```

### Final measured results

Environment: Apple M4 Pro, 12 logical CPUs, 24 GiB RAM,
darwin 25.5.0, Node v24.15.0, yaml 2.9.0, js-yaml 4.3.2, Chromium
140.0.7339.186. Same fixtures/dependencies and two warmups/seven samples per side.
The full phase, CPU, sampled heap/RSS, operation-count and browser timer evidence
is in [yaml-ast-benchmark.json](./yaml-ast-benchmark.json).

All table durations are milliseconds. Syntax and diagnostic P95 values are sample
maxima under the protocol above.

| Lines | Syntax median before → after | Syntax P95 before → after | 1,000 positions median before → after | Positions P95 before → after |
| --- | --- | --- | --- | --- |
| 1,000 | 22.71 → 11.66 | 24.91 → 12.37 | 26.62 → 13.47 | 27.90 → 13.83 |
| 3,000 | 62.35 → 31.40 | 66.84 → 33.04 | 74.95 → 32.19 | 78.75 → 32.33 |
| 10,000 | 222.22 → 107.67 | 227.31 → 113.31 | 243.61 → 92.31 | 256.94 → 98.08 |
| 20,000 | 533.29 → 292.40 | 558.27 → 308.32 | 506.04 → 199.29 | 510.58 → 215.46 |
| 50,000 | 2367.55 → 1100.23 | 2424.51 → 1214.69 | 1321.71 → 775.36 | 1329.92 → 783.37 |

| Lines | Warm edit median before → after | Three edits median before → after | Rename median before → after | Reorder median before → after |
| --- | --- | --- | --- | --- |
| 1,000 | 8.12 → 8.13 | 21.24 → 20.48 | 9.50 → 9.08 | 6.92 → 6.72 |
| 3,000 | 24.84 → 23.42 | 70.04 → 67.79 | 30.52 → 30.89 | 19.36 → 20.33 |
| 10,000 | 73.69 → 75.61 | 213.90 → 217.56 | 118.20 → 121.63 | 60.39 → 59.28 |
| 20,000 | 140.65 → 137.30 | 421.99 → 400.41 | 263.89 → 258.81 | 113.06 → 114.12 |
| 50,000 | 374.59 → 347.92 | 1056.72 → 1034.26 | 1099.53 → 1101.76 | 294.08 → 287.55 |

No general warm-edit, rename or reorder speedup is inferred from small differences.
Warm editing at 10,000 lines is slightly slower in this Node sample; unaffected
hydration/opening/clone/reorder phases also vary. The reliable structural changes
are the parse/conversion counts and the reproduced integrity fixes.

At 50,000 lines, isolated post-change phase medians/P95 are:

| Phase | Median | P95 |
| --- | --- | --- |
| hydration | 277.04 | 295.67 |
| open | 1152.36 | 1322.12 |
| clone | 156.06 | 156.34 |
| proposalClone | 13.85 | 14.29 |
| toJS | 6.96 | 6.99 |
| comparison | 5.85 | 5.94 |
| inspection | 46.11 | 47.90 |
| targetedMutation | 0.01 | 0.03 |
| serialization | 85.85 | 97.56 |
| invariants | 46.32 | 47.54 |

Hydration still performs eight js-yaml loads and thirteen graph traversals on this
fixture. It was measured and deliberately retained because its adapters do not all
use the same schema. A warm ordinary mutation retains one AST clone, one YAML
serialization, one YAML safety inspection and two graph checks. Its full AST→JS
conversions drop from four to three; three successive edits drop from twelve to
nine. Syntax/structural checks drop from two YAML parses to one. Batch fallback
positions move from repeated line scans to one AST parse; precise Spectral ranges
require zero extra parses. Native clone and serialization still dominate warm edits.

| Lines | Browser syntax median before → after | Browser warm edit median before → after | Syntax queued-timer delay after | Warm-edit queued-timer delay after |
| --- | --- | --- | --- | --- |
| 1,000 | 9.40 → 4.80 | 5.00 → 5.30 | 4.80 | 5.30 |
| 3,000 | 38.20 → 13.40 | 16.00 → 14.60 | 13.40 | 14.60 |
| 10,000 | 107.90 → 51.80 | 50.90 → 48.50 | 51.80 | 48.50 |
| 20,000 | 263.00 → 129.20 | 102.80 → 98.40 | 129.40 | 98.50 |
| 50,000 | 1106.20 → 494.00 | 259.70 → 267.80 | 494.10 | 267.90 |

The browser still executes synchronous long tasks on large contracts. Its warm-edit
results do not show a consistent improvement; at 50,000 lines the median increases
slightly in this campaign. No claim is made that editor blocking has disappeared.
The queued timer is direct evidence of library main-thread blocking, not a complete
user-interaction or rendering benchmark.

### Sparse fallback regression and residual costs

**Known performance regression:** resolving a single fallback pointer from a cold
source requires a complete AST instead of the previous approximate line scan.
The focused run uses the same valid fixtures, seven samples and two warmups:

| Lines | Previous median/P95 | AST resolver median/P95 |
| --- | --- | --- |
| 1,000 | 0.06 / 0.06 | 11.96 / 12.54 |
| 10,000 | 0.28 / 0.29 | 109.24 / 111.77 |
| 50,000 | 1.39 / 1.41 | 1120.03 / 1268.87 |

This is a correctness/cold-start tradeoff, not a universal positioning speedup.
It must be considered when sizing workers that produce only a few root/missing
Spectral ranges on very large contracts. Structural checks already share their
AST; precise Spectral ranges bypass indexing. The frontend enrichment's existing
100,000-character/250-problem ceilings remain unchanged. No global AST cache or
silent loss of diagnostic positions is introduced to hide this cost.

A separate local parser profile confirmed that disabling unique-key checks could
reduce cold AST construction time. That shortcut was **not implemented**: native
parser defaults, duplicate detection in admission/structural validation and all
Modeling integrity checks remain intact. The position resolver is a best-effort
locator, not a validator; reducing work there would need a deliberately scoped
parser-compatibility decision. Default parser validation was not weakened merely
to improve benchmark results.

Partially invalid sources are measured separately at 1,000, 10,000 and 50,000
lines for both syntax failure and batch positions. Their paired inputs and
samples are in `browser.edgeResults` in the evidence JSON (these phases execute
in Node before the browser probes). Shared-alias edits and cyclic/multiple-document
refusals have semantic assertions in each campaign and dedicated regression tests.

Reproduce the focused valid-source fallback campaign with:

```sh
YAML_BENCHMARK_BASE=526f5f3 YAML_BENCHMARK_SAMPLES=7 \
  YAML_BENCHMARK_SKIP_MATRIX=1 YAML_BENCHMARK_EDGE_OPERATIONS=sparsePositions \
  YAML_BENCHMARK_OUTPUT=/tmp/apiora-yaml-sparse.json \
  node --expose-gc scripts/benchmark-yaml-ast.mjs
```

### Review decisions and intentionally deferred work

- Retain the native transaction clone: it is the isolation boundary for failure
  and stale-session rejection. No shared AST is modified in place.
- Retain candidate/final graph checks, protected alias comparisons, unsupported
  schema preservation, alias-order verification and snapshot invalidation rules.
- Retain graph-safe `JSON.stringify` comparisons. Removing them without an equally
  precise ownership/invariant proof would change patch/no-op behavior.
- Retain the two YAML libraries and mixed-schema snapshot adapters. The measured
  eight-load hydration path is a concrete future target, not a safe global rename
  from one parser to another.
- Retain Spectral's parser, ruleset cache, degraded-operation recovery parse,
  reference guard, durable worker/cache pipeline and diagnostic result contracts.
- Do not introduce a Web Worker, global AST cache, new HTTP endpoint, service,
  remote import or network destination. A worker/off-thread strategy or reuse of
  Spectral's own source map needs separate application-level measurements and parity.
- The first reference-rewrite regression was rejected after measurement. The final
  rename copies reference ancestors once and keeps one existing-reference native rewrite.
- No broad style cleanup, version bump, infrastructure change or dependency-version
  upgrade is part of this diff. The diagnostics package declares `yaml` 2.9.0,
  already present in the workspace, because it now owns native AST access.

The rename rows use a focused seven-sample rerun after replacing the full JS copy
with reference-ancestor copying; all input hashes were checked against the main
campaign. Their raw results are retained as `renameRecheck`. The standalone
`proposalClone` phase is a reference full-JS clone experiment, not a phase used by
ordinary mutations or the final rename implementation.

Do not pass a mutated Modeling transaction AST to a position resolver as if its
ranges were freshly parsed: serialization does not rebuild source offsets. The
production structural-position path passes the document freshly parsed from its
exact source; Spectral fallback builds its own per-operation source index. Reusing
Modeling's editing snapshot to avoid this cost would risk stale diagnostic ranges.

### Final verification and remaining limitations

The stabilized code passed these checks, after the rename compilation issue was
corrected without adding DOM/Node types or dependencies to the shared package:

| Check | Result |
| --- | --- |
| `turbo run lint typecheck build --concurrency=1` | 30/30 tasks passed, including Angular, backend, worker and docs builds. |
| `pnpm --filter @apiora/backend test --runInBand` | 51 suites / 193 tests passed. |
| `turbo run test --filter='!@apiora/backend' --concurrency=1` | 21/21 tasks passed, including their required builds. |
| Diagnostics / parser / studio-spec | 65 / 59 / 209 tests passed (5 / 3 / 25 suites). |
| OAS Check / diff / Spectral | 5 / 7 / 62 tests passed (1 / 2 / 9 suites), including Business BPCE diagnostic parity. |
| Frontend / linter | 602 / 31 tests passed (103 / 4 suites), including session identity, stale acknowledgements and cache/publication scenarios. |
| Browser `modeling-integrity`, `modeling-schema-compatibility`, `modeling-save-coalescing` | Final full run: 17/17 passed in 45.8 seconds. API mocked, non-loopback access directed to a closed local proxy. |
| Changed TypeScript/benchmark formatting | 23 files checked; the existing studio/frontend configurations were reused. Unmodified barrel/explorer formatting was preserved using ranges. |
| `pnpm install --frozen-lockfile --ignore-scripts --offline` | Passed; no lockfile regeneration required. |
| `node scripts/check-versions.mjs` | 17 manifests/release manifest match 0.35.0. No versioning change. |
| `git diff --check` | Passed. |
| `pnpm peers check` | Reports an inherited gRPC peer mismatch: installed 1.14.7 versus 1.14.5 in the Terminus lock record. Both records and the workspace override are identical to baseline main. Not suppressed or changed here. |

There are 56 added test cases relative to the starting diagnostics/parser/studio
suites. An initial browser run passed 16/17 and timed out during drag/drop in the
3.0.2 lifecycle test. Its isolated rerun and the final full run passed. No assertion,
timeout or retry policy was relaxed to obtain the final result. This remains a
recorded timing-sensitive test observation, not proof of deterministic browser timing.

The frontend retains four existing accessibility lint warnings and existing CommonJS
optimization warnings. They do not fail the build and are outside this diff. No
lint/TypeScript rule, integrity guard or test was disabled. Formatter-only changes
outside the affected implementation were excluded where baseline layout differed.

The browser suite covers Swagger 2/OAS 3.x edits, unsupported neighboring schemas,
cyclic refusal without save, shared anchors/read-only aliases, referenced-model
removal refusal, inline request edits, opaque payloads, rename followed by another
edit, inverse/no-op saving, navigation flush, 412 preservation, project switching,
reorder, export/download and reload. These are local mocked-API scenarios, not a
new replay against a live BPCE backend, PostgreSQL, S3 or durable worker. Existing
backend/linter unit and Spectral reference tests pass; no production dataset or
BPCE environment was available for certification. Real lint-cache hit/miss and
cross-service network traffic were not newly measured by this YAML-focused review.

Residual risks are explicit: cold sparse positioning is slower, large synchronous
browser tasks remain, snapshot hydration still parses eight times with mixed
schemas, empirical tails/memory samples are limited, and custom/production
contracts beyond the test corpus are unverified. Validate the sparse-fallback rate
and worker latency on representative sanitized BPCE workloads before treating
these package microbenchmarks as a production capacity estimate. A later source-map
reuse/off-thread investigation must preserve diagnostic parity and require no new
network opening.

The implementation introduces no network destination or HTTP protocol change:
all new work is in-process AST/proposal processing. The existing network topology,
lint hashing/cache identity, durable job lifecycle and save coalescing remain intact.
No staging, commit, push or release was performed; this report and diff await review.

The batch, sparse and incomplete-position rows were remeasured after scalar alias-key
coverage was added. Paired seven-sample results are retained in `positionsRecheck`,
and source hashes match the earlier corpus. Syntax, mutation, cloning and browser
probe paths were unchanged by that key-location correction. No figures from the
screening rename regression or double-counted preliminary instrumentation are used
as final operation-count evidence.
