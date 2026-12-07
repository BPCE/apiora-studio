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
