# API Paths native reordering validation

Date: 2026-12-09. Branch: `feature/paths-reordering`.
Base: up-to-date `origin/main`, `1ca07ea` (release 0.32.1).

## Behavior and native ordering

The existing Action / HTTP method / Path / Delete table and Add path action remain.
A dedicated handle uses the same Angular CDK and Modeling reorder directives,
styles and Alt+ArrowUp / Alt+ArrowDown bindings. Inputs, selects and delete buttons
are not drag handles. The handle tooltip explains that different paths move as a
group. Empty/unpersisted rows have disabled handles; ambiguous duplicate rows are
not reordered.

Within one path, only the native method pair moves in its Path Item. Between
paths, the entire native Path Item moves, including all its methods and common
metadata. An operation's URL never changes as a result of a drop. The form adopts
the representable native order and reuses its existing FormGroup identities.

The previous Paths and endpoint adapters used a fixed HTTP-method enumeration.
They now enumerate supported methods in native map order. Modeling Requests and
Responses therefore follow the same path/method order. Existing Endpoints studio
payloads retain IDs and details but are projected in canonical path order, with
unmatched draft endpoints kept after known operations. No order property or new
persistent ordering source is introduced. Swagger receives the updated document;
its own grouping behavior is not overridden.

## Mutation and persistence

`reorderApiPaths` reuses `mergeModelingStudioYaml`, `reorderModelingYaml`,
`reorderModelingDocument`, alias-order verification and `ModelingYamlDocument`.
Existing YAML nodes move without reconstructing operations or opaque schemas.
Comments, operation IDs, parameters, bodies, responses, security, tags,
extensions and unrelated schema data remain intact in regression fixtures.
Moving an anchor behind its alias is refused atomically.

The page obtains its AST from `ProjectSpecSessionService` for the exact current
entry. Successful drops atomically publish canonical document, export YAML,
persisted YAML and the derived AST through the existing identity-fenced commit.
The cache is released when leaving Paths. During a drag there is no document
mutation, AST creation, save or preview render. Canceled and unchanged moves do
not enter the mutation path.

Paths opts into the existing shared save scheduler: 600ms quiet period, 2500ms
maximum scheduling delay, serialized requests and stale-acknowledgement fencing.
No other journey step's scheduling is changed. Export flushes pending work;
navigation uses the existing queue-draining guard; unloading warns for unsaved
work through the existing host.

### Input editing after a drop

Testing exposed a pre-existing Paths merge issue: a summary edit could be ignored
when a generic Info/server overlay was chosen for an OAS 3 form rebuild.
`updateApiPathSummaries` patches only existing operation summaries when native
path/method topology is unchanged. This preserves comments, aliases, metadata
and unrelated paths, instead of regenerating the contract. Shared operation
anchors remain protected. Topology-changing add/remove/path/method edits retain
the existing form pipeline; no general Paths editor rewrite is included.

## Reproducible checks

```sh
pnpm --filter @apiora/studio-spec build
pnpm --filter @apiora/studio-spec test
pnpm --filter @apiora/studio-spec typecheck
pnpm --filter @apiora/frontend test --watch=false
pnpm --filter @apiora/frontend lint
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.app.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.spec.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.e2e.json
pnpm --filter @apiora/frontend exec playwright test
pnpm --filter @apiora/frontend exec ng build
```

`paths-reordering.spec.ts` uses real Chromium interactions in native panels for
Swagger 2, OAS 3.0.3 and OAS 3.1.0: group drops, method moves, cancellation,
unchanged positions, rapid edits, post-move action editing, Code Editor, export,
reload and Modeling response order. Full-document assertions cover unrelated
metadata and comments. Browser probes assert zero AST parses/session writes/
commits/preview renders during drag and cancellation. Additional domain tests
cover alias rejection, immutable source data, opaque data, native projection
order, existing endpoint identities and targeted summary changes.

Screenshots are local inspection artifacts only, stored outside Git. Native
light/dark views were visually inspected without injected sizing rules.

## Real isolated backend measurements

Use the existing environment harness with locally built API and worker:

```sh
pnpm --filter @apiora/backend build
node scripts/modeling-review-environment.mjs start
PATHS_REVIEW_FRONTEND_URL=http://127.0.0.1:4215 \
  node scripts/paths-review-live.mjs /tmp/apiora-modeling-review-<id>/state.json
node scripts/modeling-review-environment.mjs stop /tmp/apiora-modeling-review-<id>
```

An optional third argument selects comma-separated scenario names. The harness
rejects nonlocal service/database URLs. Private credentials, state, worker trace
and raw results remain in the private `/tmp` environment. No production access
is required. Measurements use real HTTP requests, durable revision rows, lint job
rows and existing worker instrumentation for actual Spectral executions. Each
project's initial import/promotion is settled and excluded from its deltas.
| Scenario | OAS | PUTs | Durable revisions | Jobs | Spectral runs | Local commits |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| simple-2 | 2.0 | 1 | 1 | 1 | 1 | 1 |
| simple-30 | 3.0.3 | 1 | 1 | 1 | 1 | 1 |
| simple-31 | 3.1.0 | 1 | 1 | 1 | 1 | 1 |
| cancel | 3.1.0 | 0 | 0 | 0 | 0 | 0 |
| same-position | 3.1.0 | 0 | 0 | 0 | 0 | 0 |
| ten-rapid | 3.1.0 | 1 | 1 | 1 | 1 | 10 |
| drop-then-edit | 3.1.0 | 1 | 1 | 1 | 1 | 2 |
| inverse-original-format | 3.1.0 | 1 | 1 | 1 | 1 | 2 |
| inverse-normalized-format | 3.1.0 | 0 | 0 | 0 | 0 | 2 |

All nine scenarios passed. During pointer drags, the harness also checks unchanged
session state, zero PUTs and no additional jobs before releasing the pointer.
The ten-move burst made ten local commits in about 223ms but only one durable
save/job/run. A drop plus action edit made two local commits and one durable save.
Edit-triggered jobs in the isolated database were confirmed `succeeded`.

An inverse on the original, non-normalized input produces one save/job/run because
the existing YAML serializer normalizes its formatting. Its semantic document and
native order are restored. An inverse on already-normalized input restores exact
bytes and produces zero saves/jobs/runs, despite two local order commits. No hash,
cache or lint bypass was introduced to hide these differences.

## Large-contract measurements

The full Chromium run measured the first keyboard reorder until native row order
was visibly updated, including first AST construction and browser/test overhead:

| Additional YAML data lines | Observed time | Saves for two settled moves | AST parses for both moves |
| -------------------------: | ------------: | --------------------------: | ------------------------: |
|                      1,000 |          33ms |                           2 |                         1 |
|                     10,000 |          79ms |                           2 |                         1 |
|                     50,000 |         241ms |                           2 |                         1 |

Each contract retains five rendered operation rows and a large opaque extension;
these measurements test YAML volume and AST reuse, not thousands of rendered
form controls. Semantic equality is checked after reordering. These are local
single-run observations, not latency guarantees or a comparison against a Paths
reorder baseline (which did not exist). Existing Modeling large-drop scenarios
also pass in the complete browser suite.

## Final checks

| Check                                               | Result                                            |
| --------------------------------------------------- | ------------------------------------------------- |
| Frontend unit tests                                 | 568 passed, zero failed/skipped                   |
| Studio-spec unit tests                              | 194 passed, zero failed/skipped                   |
| Full Chromium suite                                 | 76 passed, zero failed, 2 environment-gated skips |
| Real isolated backend scenarios                     | 9 passed                                          |
| Frontend lint                                       | Passed with four pre-existing template warnings   |
| New browser test/probe ESLint                       | Passed                                            |
| App, unit and E2E TypeScript checks                 | Passed                                            |
| Studio-spec typecheck and ESM/CJS/declaration build | Passed                                            |
| Backend build for isolated validation               | Passed                                            |
| Frontend production build                           | Passed with existing budget/CommonJS warnings     |
| Prettier on affected files and reports              | Passed                                            |
| `git diff --check`                                  | Passed                                            |

The main automated suites total **838 passed, 0 failed, 2 skipped**. The two
existing diagnostics-volume tests require separately provisioned small/large
`BENCHMARK_SESSIONS`; they were not repurposed for these Paths measurements.
Targeted replays and local screenshot inspection are not counted twice. The
nine backend scenarios are reported separately from the main suite total.

Initial Angular bundle: **1,195,190 bytes**, leaving **4,810 bytes** below the
unchanged 1,200,000-byte error budget. Existing initial/style warning thresholds
and CommonJS warnings remain; no budget or lint rule is changed.

## Limitations and delivery

- Supported visual HTTP methods remain GET, POST, PUT, PATCH and DELETE. Other
  native Path Item keys/operations are preserved; their visual support is not
  expanded by this ticket.
- Unsafe anchor order and ambiguous duplicate path/method rows are refused.
- Adding/removing/changing path topology retains the existing form merge behavior;
  only reordering and existing-operation summary edits use the new native adapters.
- A first serialization can normalize YAML formatting, as measured above; comments,
  aliases and unrelated semantic data are preserved by the order mutation.
- Production unsupported-schema names and deployed behavior cannot be confirmed
  without the missing production evidence. See the separate investigation report.

No production linter code, hashing, cache, deduplication, jobs, worker scheduling
or publication mechanism is modified. No extra save or lint optimization is added.
The existing scheduler and serial queue supply the requested guarantees.

The initial attempt to start the review environment failed because the backend
build was missing. Its isolated worker/database/bucket were removed; a freshly
built environment was then used for the reported measurements. Validation services
are stopped and their dedicated database/bucket are removed after the run. No
local development or production resources are modified.

Keep the Paths feature and the empty-object false-positive fix separate when
committing. Suggested main commit:
`feat(paths): support drag and drop with native YAML ordering`.
The unsupported-schema correction has its own file/test/report scope, documented
in `paths-unsupported-schemas-investigation.md`.
No commit, push, merge or release is performed before review of this delivery.

## Manual resource-family fixture generator

```sh
node scripts/generate-paths-reordering-demo.mjs
node scripts/generate-paths-reordering-demo.mjs --version 2.0 --output /tmp/paths-swagger2.yaml
node scripts/generate-paths-reordering-demo.mjs --version 3.1.0 --groups 3 --output /tmp/paths-families.yaml
```

The default, Git-ignored output is `scripts/paths-reordering-demo.yaml` (OAS 3.0.3).
It contains 15 paths, 30 operations, five tagged resource families (Pet, Order,
Customer, Product and Inventory) and nine different schemas. Each family has a
collection with POST/GET, an item path with DELETE/GET/PUT, and a search path.
Multiple groups use separate `/shop-N` prefixes. Shared parameters, security,
request payloads, response references, nested objects/arrays and `x-demo-family`
metadata allow checking preservation during moves. No network request is made.

Manual checks after importing the generated YAML:

1. Move GET above POST within `/pets`: only method order should change.
2. Move `/pets/search` before `/pets`: the native path group moves within the Pet family.
3. Drag an operation of `/pets/{petId}` across `/orders`: all operations of its
   native path move together; the URL, tag and payload references stay unchanged.
4. Check Modeling Responses (all methods) and Requests (body-capable methods),
   Code Editor, export and reload. Tagged Swagger groups remain Swagger's own view.
5. Repeat with Alt+ArrowUp/Alt+ArrowDown on a handle.

Generator validation: default OAS 3.0.3, Swagger 2 and a two-group OAS 3.1 fixture
pass the existing structural checker; operation IDs are unique and all local
references resolve. Generated YAML is retained locally, excluded from Git.
