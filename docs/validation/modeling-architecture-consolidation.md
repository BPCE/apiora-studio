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
