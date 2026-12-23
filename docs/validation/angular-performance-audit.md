# Angular performance audit

16 December 2026 · Apiora Studio 0.35.2 · main `133e819` including #209 (`e37f730`) · audit branch `feature/angular-performance-engineering`

**Decision.** Prioritize repeated projection work and the import/export boundary. Keep the 20,000-line guard pending [capacity and integrity evidence](large-contract-support-audit.md). The application already uses zoneless change detection. There is no measured case here for a framework migration or blanket virtualization. See the [independent PR plan](../tickets/angular-performance-engineering.md) and [machine-readable samples](angular-performance-baseline.json).

## Measurement contract

- Apple M4 Pro, 12 logical CPUs, 24 GiB, Darwin 25.5.0 arm64, Node 24.15.0, Angular 21.2.27 production, Playwright 1.55.1 headless Chromium 140.0.7339.186, 1480 × 960. Local desktop, sequential clients, no CPU/network shaping, no production data or quota simulation. Other host activity and thermal state uncontrolled.
- Reused [Modeling review](../../scripts/modeling-review-environment.mjs), [worker tracing](../../scripts/k6/trace-pipeline.mjs), real NestJS in test mode, private PostgreSQL database and SeaweedFS S3 bucket, real Piscina consumer. Default fixture rule checks descriptions below `$..properties.*`. Separate runs use the [offline Business fixture](../../packages/oas-spectral/fixtures/business-bpce/README.md). Local login token injected before navigation. Only project setup and independent observations use the Node client. Browser actions exercise the actual SPA.
- [Harness](../../scripts/angular-performance-audit.mjs) serves built assets with gzip and a one-hour cache on 127.0.0.1:4200, proxies `/v1` to loopback port 3107 and returns empty runtime overrides. Browser DNS restriction and a dead proxy except loopback, service workers blocked. All retained runs show zero observed foreign-origin page requests and zero page exceptions. This counter excludes null origins, counts attempts, and cannot certify infrastructure egress. Node-side instrumentation restricted service sockets to local destinations during this campaign. No new runtime destinations, direct browser storage calls or production traffic. Package installation was separate.
- Cold means fresh browser context with an empty browser cache in an existing browser process. Warm means same-tab document navigation with cached assets. Both rebuild Angular state. The local server and worker may already be warm. Repeats use the identical project three times per size. Other replicates vary a one-letter fixture label to isolate jobs. Single-pass size sweeps describe shape. They cannot establish percentiles.
- `measure` times the action through two animation frames, including Playwright and locator waits. `eventMax` is the maximum delivered Event Timing duration with interaction ID and 16 ms reporting threshold per window, a synthetic input-through-presentation proxy. Zero means no qualifying observation. Field INP requires real user sessions. `long` and `max` count and bound observed long tasks. `blocking` sums duration above 50 ms for each such task within the action window, a local TBT analogue. Async reporting can shift events between phases. No Lighthouse navigation score.
- CDP TaskDuration delta (`cpuTask`) estimates renderer activity in ms, without OS CPU accounting. ScriptDuration, LayoutDuration and RecalcStyleDuration overlap other measurements. DOM counts elements in the document. `http` counts page request events including cache hits, `api` counts paths under `/v1/`, `puts` counts spec PUTs. Observer `mounts` and `freeze` count host insertions, not React commits. See profile below for actual method hits. `sha` is the first 12 hex digits of the synthetic input SHA-256. The JSON header defines tuple columns. All times are in milliseconds unless marked otherwise.

## Opening and rendering

Median of three per cell, `repeatSmall` and `repeat`. Open ends at the first visible model plus two frames. Preview is a separate wait until Swagger DOM attachment plus two frames. Locator polling rounds the preview wait to roughly 800 ms here. It cannot determine first visible pixel time.

|  Lines | Phase        |  Wall |  Task | Script | Layout / style | Long tasks / max | Blocking |    DOM |
| -----: | ------------ | ----: | ----: | -----: | -------------: | ---------------: | -------: | -----: |
|  1,000 | Cold         | 308.4 | 288.2 |  231.9 |     13.9 / 4.5 |          2 / 119 |       94 |    736 |
|  1,000 | Warm         | 212.6 | 154.3 |   99.6 |      2.5 / 3.3 |           1 / 66 |       16 |    736 |
|  1,000 | Cold preview | 798.4 | 103.5 |   43.8 |      4.6 / 0.3 |            0 / 0 |        0 |  1,329 |
| 20,000 | Cold         | 926.9 | 879.1 |  808.1 |    20.5 / 10.6 |          3 / 625 |      658 |  4,831 |
| 20,000 | Warm         | 738.4 | 728.6 |  663.3 |      8.3 / 9.4 |          2 / 599 |      550 |  4,831 |
| 20,000 | Cold preview | 798.8 | 374.0 |   91.2 |     13.8 / 0.3 |          1 / 259 |      209 | 10,429 |
| 20,000 | Warm preview | 806.1 | 342.9 |   75.2 |     12.6 / 0.3 |          1 / 245 |      195 | 10,429 |

At 20,000 lines cold open ranged from 909.9 to 930.8 ms, warm from 737.0 to 739.2. Cached scripts still leave a median 599 ms uninterrupted task. The [size sweep](large-contract-support-audit.md) separates lines from model count. With 502 models, filtering `Item000` and clearing took 64.2 and 52.4 ms versus 38.6 and 26.3 for 47 models. Neither median shows a long task. The two file-import runs separately measured Info → Modeling at 611.3 and 902.0 ms.

## What runs on a change

Separate optimized build with local source maps. CDP precise function coverage and CPU sampling with timeline tracing, two 3,000-line runs (`coverage`, `covB`). Angular DevTools development hooks would change this build. Function counts are diagnostic, dependent on V8 optimization and the pinned map locations in `calls`. Re-map when dependencies change. `refreshView` includes embedded views. Ticks and repaints have different lifetimes. Blank activity appears as zero for the selected functions only.

| Window                                            | Angular ticks / refreshView | js-yaml load / dump | yaml parseDocument / toJS / toString | Graph guard calls | Swagger render / mount |
| ------------------------------------------------- | --------------------------: | ------------------: | -----------------------------------: | ----------------: | ---------------------: |
| Navigate through Swagger attachment               |                     9 / 732 |              12 / 2 |                            3 / 3 / 0 |            16,624 |                  1 / 1 |
| Filter Customer                                   |                      1 / 24 |               0 / 0 |                            0 / 0 / 0 |                 0 |                  0 / 0 |
| Change name and tab away                          |                     2 / 374 |               0 / 0 |                            1 / 4 / 1 |                34 |                  0 / 0 |
| Await save and publication                        |                 5 / 299–300 |               9 / 0 |                            0 / 0 / 0 |                31 |                  1 / 0 |
| Switch to Ace                                     |                      1 / 23 |               1 / 1 |                            1 / 1 / 0 |             3,703 |                  0 / 0 |
| Switch to Linter, replace Ace text and await save |                   8–9 / 157 |              19 / 4 |                            3 / 3 / 0 |            12,942 |                  0 / 0 |

Graph counts include subtree checks. Multiplying them by whole-document cost would overstate work. The previous [hydration microbenchmark](yaml-ast-benchmark.json) counted eight loads and thirteen traversals in a narrower operation. Navigation also prepares the page, session, form and preview. No before/after speedup can be inferred. The edit window already benefits from source-bound mutation. Save still invokes snapshot parsing and multiple readers. In both profiles the explorer template ran once during edit and once while waiting for publication. The field-row template ran four times during edit. This gives testable invalidation boundaries, without proving that every refresh was redundant.

First profile, 8,184 samples including synthetic text insertion. Top mapped leaf samples were Swagger bundle 304, js-yaml 191, graph safety 133, lexer 73 and parser 45. Program 3,876, idle 3,068 and unmapped 190 limit attribution. Across this instrumented sequence, complete timeline events summed to 993 ms Layout, 101.2 UpdateLayoutTree, 11.8 PrePaint, 23 Paint, 8.2 EvaluateScript and 1.1 v8.compile. These are non-exclusive event sums. Total parsing cost and single-open cost cannot be isolated from them. Coverage changes execution speed. Use the uninstrumented-build rows above for user timings.

## Interactions and correctness

Three 3,000-line runs (`ui`, `uiB`, `uiC`). Medians include checks and automation where relevant.

| Action                                                  |             Wall ms | Evidence and limits                                                                                                                                                                      |
| ------------------------------------------------------- | ------------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scroll model list                                       |             1,022.3 | 60 scripted frame steps, p95 frame interval 17 ms. No evidence of sustained jank here.                                                                                                   |
| Select nested model, collapse, reopen                   |    78 / 64.3 / 64.7 | Model selection event maximum median 48 ms. One branch exercised.                                                                                                                        |
| Drag last field to first                                |               235.5 | Includes ten pointer steps. Field order changed in all runs. Median event maximum 48 ms.                                                                                                 |
| Add, remove, rename referenced model                    | 90.8 / 81.8 / 131.5 | Field count restored. Saved and exported CustomerLink points to Client.                                                                                                                  |
| Open Ace, invalid YAML annotation, missing info.version | 137.9 / 30.8 / 48.2 | Real editor, programmatic invalid values. Clicking the problem took 65.7 ms and moved the cursor to info. Preview host still present. Marker geometry and pixel equivalence unverified.  |
| Type comment, undo and redo                             |        497.5 / 47.4 | Includes 20 ms per typed character. Median maximum typing event 32 ms. Content changed on undo and matched on redo.                                                                      |
| Three rapid revisions                                   |             2,231.7 | Includes persistence and waiting for a non-stale publication. Last value present in storage and export. Two spec PUTs and three jobs including import across each whole interaction run. |
| Linter first page, next page                            |         334.7 / 129 | 20 then 40 items. Severity filter 64.1 ms, diagnostic click 73 ms. No free-text diagnostic search in this panel.                                                                         |

**Paste control.** Playwright `keyboard.insertText` after select-all took 4,430.8 ms median with a 4,379 ms long task in the middle run by wall time. Script time was small relative to wall time. The separate `transfer` and `transfer20` runs call Ace `onPaste` with the full document and check text and persisted revision markers after each trial. Medians were 39.1 and 113.3 ms over three trials. Different mechanisms and content histories prevent subtraction. Neither simulates a trusted OS clipboard operation. Reproduce with native paste before assigning the multi-second stall to application logic.

**Publication.** The immediate menu option count in `ui` is sampled before stabilization and is unusable. Dedicated `business` runs wait for the intended option, check the selected ruleset ID on the new publication and verify HTTP 409 for the former publication. At 3,000 / 20,000 lines, 3,179 / 11,551 diagnostics, median switch-to-publication 819.2 / 1,843.5 ms, median traced Spectral execution 108.3 / 471.7 ms, three runs each. The 250 ms observer cadence, queue, storage and publication contribute to wall time. Loading 40 → 200 diagnostics raised document elements 1,860 → 2,980 and 5,136 → 6,256. Only the first 200 were rendered. No evidence that scrolling all 11,551 would remain smooth. No uncontrolled concurrent-writer race was induced.

## Source map of work and risk

Paths below are relative to `apps/frontend/src/app/features/projects/` unless explicit. Counts from [static scan](../../scripts/angular-performance-summary.mjs) cover 194 non-spec app TypeScript files and external HTML templates. Token counts include imports and comments. They measure review scope. Runtime counts come from CDP.

### Change detection, signals and projections

- `apps/frontend/src/app/app.config.ts:18–22` enables zoneless. All 57 app component files and 39 non-test, non-story components found in `packages/angular-ui/src` declare OnPush. No app tokens for NgZone, markForCheck or detectChanges. No zone.js bytes in the build. Signal writes, component events and template consumers deserve attention first.
- 369 signal, 239 computed, 35 effect, six untracked, six toObservable and four toSignal mentions. `pages/project-modeling/project-modeling.page.ts:308–327,391–415,458–481` combines reference lists, response/body schemas, form revision, tab and live editor data. The preview computed supplies a conditional builder. The picker follows whole model and passthrough collections. Detail synchronization reads several lists and selection keys before an untracked call. Untracked suppresses incidental dependencies inside the call, while the declared upstream reads still invalidate it. Form and save revisions have different purposes. Preserve both until event ordering is proven.
- `services/project-spec-session.service.ts:34–115` owns live export text, persisted text with Studio extensions, acknowledgement and a document tied to the current entry. `services/project-workspace.store.ts` holds the workspace view. `pages/project-modeling/project-modeling-session.util.ts:185–210` derives additional projections. `utils/project-spec-persist.util.ts:119–132` rebuilds state on acknowledgement. `project-modeling.page.ts:720–722` eagerly evaluates `buildExportYaml()` as a fallback argument. Test a lazy fallback against locked, empty, pending and unsupported-schema cases. Avoid caching mutable forms or reusing a mutated tree as a source position index.
- In `packages/studio-spec/src/`, `snapshots.ts:131–149`, `info.ts:690–691`, `modeling-responses.ts:47` and `modeling-request-bodies.ts:49` use CORE. `needs.ts:161`, `endpoints-parse.ts:599` and `modeling-parameters.ts:195` use DEFAULT. Timestamp construction and YAML merge handling can change values. Share a read-only parsed value only within one source, schema and operation, with independent error paths. Validate aliases, comments, dates, merges, unsupported extensions, empty and invalid inputs. Avoid cross-revision caches. `modeling-schema-parse.ts:86,111,260`, `modeling-schema-build.ts:24,98–100` and `modeling-form.ts:76,105,151` also guard graph boundaries. Preserve checks on untrusted or newly assembled subtrees.

### RxJS, forms and synchronization

- 71 subscribe, 81 takeUntilDestroyed, three unsubscribe, 13 switchMap, eight concatMap, two exhaustMap and no shareReplay or mergeMap mentions. Pairing token counts cannot prove teardown. `utils/project-spec-persist.host.ts:89–126,189–204` retains serial writes and lifecycle cleanup. `utils/project-spec-save.scheduler.ts:6–35` maintains a quiet timer plus a deadline. Modeling sets 600 / 2,500 ms (`project-modeling.page.ts:249`). The single-response switch to updating the current step is sequenced after PUT. Cancelling writes with a top-level switchMap could lose ordering. Each matrix edit produced one spec PUT. Six to seven API requests on opening include workspace and lint reads. No duplicate write observed, no claim of endpoint-level GET deduplication.
- 46 FormGroup, 11 FormArray, 12 valueChanges and zero statusChanges mentions. `pages/project-paths/project-paths.page.ts:274,345–367,588` separates programmatic updates with event suppression. Rebuilding nested controls and validation during full loads deserves a separate control-identity trace if Paths is optimized. Modeling field interaction is primarily signal and document driven. No evidence here of a validator storm or a per-keystroke rebuild of the entire project form. Constructor and validator invocations across every route were not measured.
- `components/openapi-yaml-editor/openapi-yaml-editor.component.ts:50–68,125–151` and `utils/editor/yaml-editor-workbench.ts:154–170,499–548` connect Ace change notifications, text reads, syntax/structural checks and markers. `utils/editor/project-step-code-editor.bridge.ts:76–89,133–141,174–194` schedules later processing (280/300 ms windows in `project-step-code-editor.constants.ts:1–5`). Reading text before coalescing can still cost work. Keep cursor, dirty state, last valid document, export, undo and revision identity in lockstep.
- `components/project-linter-panel/project-linter-panel.component.ts:46,139–160,205,324–392,459–460` and its template lines 10,48 implement filters, effect cleanup, page loading, append by copying and track keys. `utils/lint/core/project-lint-poll.const.ts:3–7` uses short HTTP intervals then 5 s gaps for about three minutes. Maintain stale-page checks, unsubscribe and generation guards. The test observer polls independently. Optimizing GET traffic requires matching endpoint, revision, request scope and cancellation.

### Rendering and lifetimes

- 77 external-template loops, six tracking by index. `components/modeling-explorer/modeling-explorer.component.html:93,162` tracks IDs and folder keys. Its TypeScript lines 143–174 filter and sort from template methods and rebuild drag key arrays. `components/modeling-fields-tree/modeling-field-row.component.html:164–202` recurses by child ID and uses index for type segments. Index-based tracking on presentation fragments alone does not demonstrate a reorder bug. Prefer a single computed filtered view and derived keys if profiling shows repeated work. Recheck manual order, alphabetical modes and edit focus.
- `pages/project-modeling/project-modeling.page.html:527–542` gates preview. `components/swagger-preview/swagger-preview.component.ts:28,47–112,116–158,169–241` loads Swagger lazily, delays rendering 400 ms, serializes to compare, checks tag layout, can update in place or remount, temporarily duplicates content for visual continuity and restores scroll by generation. Initial attachment produced one mount, the observed save one render without another mount, hidden edit zero Swagger renders. Remaining hidden work includes the editor and persistence. No explicit third-party unmount seen. Verify tag changes, late bundle resolution, cleanup and last-valid content using DOM assertions before changing lifecycle. Host presence alone proves none of these.
- 16 addEventListener, 15 removeEventListener, 38 setTimeout and four setInterval tokens. Workbench lines 154–170,421,473–486,525–547 clean up editor, resize and splitter bindings, with local controls and transient drag listeners. Check destruction during drag. Preview timers have effect cleanup. Modeling releases its session document at destruction (`project-modeling.page.ts:478–481`). The singleton maps for session text and acknowledgements have no observed size-based eviction. Unsaved state must survive navigation.

### Heap evidence

`memoryB`, one live SPA, 1,000-line contracts, list → Modeling → preview → property edit → successful save → Ace → list. Cycles 1–6 reopen one project, 7–12 rotate three others. Wait 1.2 s, record JS heap before and after two CDP garbage collections, inspect six heap snapshots and delete raw files. Last point adds 8 s idle.

| Cycle | Before / after MiB | JS listeners | Detached native heap nodes |
| ----- | -----------------: | -----------: | -------------------------: |
| 0     |          7.6 / 5.5 |          193 |                        105 |
| 2     |        33.7 / 25.4 |          665 |                      3,629 |
| 6     |        27.1 / 26.6 |          665 |                      3,629 |
| 9     |        27.1 / 24.3 |          434 |                      1,868 |
| 12    |        32.9 / 24.8 |          434 |                      1,868 |
| Idle  |        24.8 / 24.8 |          434 |                      1,868 |

8.1 MiB reclaimed at cycle 12. About 19.3 MiB more retained than the pre-editor list, including loaded libraries. Two native name matches for Ace and one preview host remain at idle. These are selectors in heap node names. They cannot identify instance counts. No sustained per-cycle growth demonstrated. Minification, string representations, retained library state and forced GC prevent attribution to destroyed components, individual ASTs, forms or diagnostic arrays. Retainer paths, many unique large projects and long-running sessions remain open checks. Do not equate V8 heap to renderer RSS.

### Bundle and loading

`apps/frontend/angular.json:25–66` and production `stats.json`. Initial JS + CSS static import closure 1,196,093 raw bytes, estimated transfer 220.09 kB, only 3,907 bytes below the 1.2 MB error budget. Existing warnings at 900 kB initial and 23.16 kB Modeling stylesheet versus 18 kB warning / 24 kB error. Keep budgets.

| Contributor    | Initial bytes | Interpretation                                                                                                |
| -------------- | ------------: | ------------------------------------------------------------------------------------------------------------- |
| Zod            |       454,401 | Shared runtime validation. Trace actual eager schema imports before moving anything.                          |
| Swagger        |       177,232 | Eager style payload. Bundle JS entry 1,410,322 bytes deferred. Check scoped lazy CSS and first-paint styling. |
| Phosphor       |       138,998 | Review used icon weights and glyph coverage.                                                                  |
| Angular core   |       137,935 | Framework baseline.                                                                                           |
| js-yaml / yaml |         0 / 0 | Lazy 43,565 / 97,868 bytes, distinct semantics and source preservation.                                       |
| Mermaid        |             0 | 1,447,634 bytes across outputs. CommonJS warnings include cytoscape-fcose, sanitize-url and dayjs.            |

No identical input path contributed positive bytes to multiple JS/CSS outputs by the stats scan. Different package versions, bundled vendor internals and copied assets escape this check. Tree shaking cannot be evaluated from package size alone. Ace is a copied asset loaded via `utils/editor/ace-editor.loader.ts:1–31` and a shared promise, outside the JS module totals. The 20,000-line Modeling route through preview requested 35 JS resources, 900,198 transferred bytes including overhead and 3,163,532 decoded on the first cold sample, zero transfer on warm reload. This route includes lazy chunks. Avoid conflating these values with the initial closure or treating warm/cold differences as pure network time.

## Off-main-thread feasibility

Candidate order after reducing redundant work. Parse and validate immutable editor text, project read-only data, then evaluate source positions on cold fallback paths. AST construction and serialization are synchronous too. Keep transactional mutation and source ownership together. Search and filtering showed limited headroom. Form controls, Angular view work, Ace DOM and Swagger DOM remain on the main thread.

`transfer` / `transfer20` run ten measured same-realm `structuredClone` calls after one warm-up per shape. Mean 3,000 / 20,000 line graph copy 0.19 / 0.79 ms, string 0.03 / 0.06, byte slice 0.01 / 0.04, ownership transfer below timer resolution. Inputs are plain CORE graphs and pre-encoded buffers. This excludes encoding, worker startup, queue delay, cross-thread deserialization and duplicate peak heaps. It provides no estimate for class-based Documents with methods, aliases and comments.

If approved later, prototype a pure browser-safe read-only package operation, one immutable source per project/revision/request identity and a bounded latest-only queue. Discard old results on newer revisions, tab change and destruction. Cancellation cannot interrupt arbitrary synchronous JS without terminating its owner. Validate before applying any response. Keep serial saves and fenced publication independent. Never transfer mutable Modeling state or detach a buffer still in use. Check browser-safe dependencies, same-origin hashed worker and chunk URLs, MIME/cache behavior, deployed CSP `worker-src` and fallbacks with platform owners. No production CSP captured. No external scripts, blob permission change or new network destination assumed. Reject the design if measured scheduling, memory or CSP costs outweigh improved input latency. No worker implemented.

## Maintainability findings, separate from timings

- `project-modeling.page.ts:429,455–456,520–523` asserts the page to explorer, actions, session and ordering hosts via double casts. These bypass assignability across private state, signals and callbacks. Twelve double-cast tokens app-wide. Introduce explicit narrow typed adapters one host at a time with typechecks and tests for callback binding. No runtime benefit claimed.
- Info (874 lines), session merge (839), Modeling (830), Endpoints (821), Paths (725) combine orchestration, state and projections to varying degrees. Line count alone does not establish a God component. Keep HTTP, timing and controls in Angular. Put independently testable document semantics in studio-spec. Preserve the session's atomic revision boundary. Avoid another façade and global derived-state store.
- Relative TypeScript import scan found a persistence re-export loop (`utils/project-spec-persist.util.ts:138` ↔ `utils/project-spec-persist.host.ts:24`) and an explorer/sort storage type edge (`components/modeling-explorer/modeling-explorer.component.ts:31` ↔ `components/modeling-list-sort/modeling-list-sort.storage.ts:1`). Distinguish erased types from runtime initialization. Aliases, dynamic generation and package cycles require separate analysis. No dead code proved. A missing coverage hit is insufficient grounds for deletion.

## Reproduce

From repository root at the recorded base with these audit scripts, Node 24, pinned pnpm, local Chromium for Playwright, test-only `apps/backend/.env` and `.env.secrets`, loopback PostgreSQL with create-database access and local S3 with create-bucket access. Use an isolated machine or outbound deny policy allowing loopback during tests. Preinstall dependencies from approved sources before isolation. Free ports 3107 and 4200. No production credentials. [Session](../architecture/11-studio-spec-session.md), [frontend](../architecture/09-frontend-application.md) and [linter](../architecture/12-linter-v2.md) describe invariants.

```bash
set -euo pipefail
A=$(mktemp -d)
export NG_CLI_ANALYTICS=false
pnpm install --frozen-lockfile --prefer-offline
pnpm build
pnpm --filter @apiora/backend build
pnpm --filter @apiora/linter build
node apps/frontend/scripts/write-version.mjs
pnpm --filter @apiora/frontend exec ng build --configuration production --stats-json --output-path "$A/prod"
pnpm --filter @apiora/frontend exec ng build --configuration production --stats-json --source-map --output-path "$A/mapped"
node scripts/modeling-review-environment.mjs start > "$A/start.json"
D=$(node -p "require('$A/start.json').directory")
trap 'node scripts/modeling-review-environment.mjs stop "$D"' EXIT
run() {
  local name=$1 mode=$2 build=prod
  shift 2
  if [[ $mode == profile ]]; then build=mapped; fi
  node scripts/angular-performance-audit.mjs "$D/state.json" "$A/$build" "$mode" "$A/$name.json" "$@"
}
cases=()
for n in 1000 3000 10000 19999 20000 20001 30000 50000; do
  for v in 2.0 3.0.3 3.1.0; do cases+=("$n:$v"); done
done
for n in 20000 20001 30000 50000 100000; do cases+=("$n:3.1.0:sparse"); done
run matrix cycle "${cases[@]}"
run limits limits A
run repeatSmall repeat B 1000
run repeat repeat A 20000
run ui interactions A 3000
run uiB interactions B 3000
run uiC interactions C 3000
run coverage profile B 3000
run covB profile C 3000
run memoryB memory B 1000
run transfer transfer A 3000
run transfer20 transfer A 20000
run edge boundary B
run edge2 boundary C
run business business A 3000
run bizB business B 3000
run bizC business C 3000
run biz20 business B 20000
run biz20C business C 20000
run biz20D business D 20000
node scripts/angular-performance-summary.mjs "$A" "$A/baseline.json"
```

Run as a Bash script so EXIT cleanup executes. Keep private state and temporary traces out of Git and dispose of the temporary directories securely after stopping. The run names select the final successful samples. Exploratory iterations are excluded. Earlier trials can affect workspace list size and cache warmth. Use a fresh isolated database for comparisons. The generator rejects failed matrix runs, unexpected admissions, incorrect counts, foreign requests and page errors. Inspect the boundary rows separately to detect changes to the reproduced failure. Only the compact baseline belongs in the report.

Verification on this base included two production builds, frontend TypeScript, 609 frontend tests, frontend lint with four existing accessibility warnings (parameter editor line 28, schema reference picker lines 3 and 75) and script syntax checks. No application, dependency, infrastructure or build budget edits.

## P1 projection reuse — 18 December 2026

Compared `7e104df` with the local P1 candidate using the same hardened runner, Apple M4 Pro, Node 24.15.0, Chromium 140.0.7339.186, real isolated services and Angular production builds with source maps. Follow the [functional setup](functional-regression.md), add `--source-map` to both builds and alternate their order by pair. Run `cycle 1000:2.0 3000:3.0.3 10000:3.1.0 20000:3.1.0` on a fresh stack for each build. Use nine pairs, six additional pairs for the first two fixtures and sixteen more for the first. Verify identical source hashes, diagnostic totals and complete cycles before comparing. Run separate passes with `APIORA_YAML_PROFILE=1` for V8 coverage and `memory P1 1000` for repeated navigation.

Median ± median absolute deviation, baseline → candidate, milliseconds. Hydration spans the spec resource response end through the first visible model and two animation frames. It includes rendering. Blocking sums long-task time above 50 ms.

| Lines / pairs | Cold            | Warm             | Hydration       | Cold blocking | Warm blocking |
| ------------- | --------------- | ---------------- | --------------- | ------------- | ------------- |
| 1,000 / 31    | 355±24 → 362±20 | 226±13 → 197±22  | 249±12 → 253±12 | 100±9 → 99±12 | 19±1 → 17±1   |
| 3,000 / 15    | 460±8 → 454±9   | 292±13 → 279±2   | 375±8 → 369±9   | 206±6 → 202±6 | 114±1 → 111±2 |
| 10,000 / 9    | 841±6 → 820±6   | 663±16 → 646±0.3 | 754±3 → 736±5   | 567±5 → 544±4 | 448±4 → 434±5 |
| 20,000 / 9    | 911±11 → 891±14 | 729±17 → 701±12  | 818±9 → 805±12  | 633±7 → 623±3 | 519±5 → 499±4 |

| Lines  | Edit to PUT response and paint | Main-thread work after response through paint | Sampled JS heap high / retained after GC (MiB) |
| ------ | ------------------------------ | --------------------------------------------- | ---------------------------------------------- |
| 1,000  | 734±1 → 734±2                  | 15.4±1.3 → 14.1±1.1                           | 30.0 / 15.3 → 28.1 / 15.3                      |
| 3,000  | 766±2 → 768±1                  | 20.6±2.0 → 17.5±1.0                           | 64.8 / 17.5 → 59.1 / 17.5                      |
| 10,000 | 916±12 → 917±3                 | 42.6±1.1 → 28.5±0.8                           | 164.3 / 25.6 → 115.6 / 25.3                    |
| 20,000 | 1009±15 → 976±2                | 49.7±1.6 → 30.8±3.5                           | 187.5 / 27.4 → 165.6 / 27.6                    |

Each snapshot previously parsed the same text independently for graph safety, identity, extras, Needs, Endpoints, bodies, responses and parameters. Save acknowledgement also read Info. The candidate uses one CORE and one DEFAULT document per operation, preserving merge keys and date handling. Canonical projections and private endpoint payloads retain independent mutable values. Structural validation and the revision-bound AST remain separate.

V8 counts per opening / edit through publication were 13 / 10 → 7 / 3 js-yaml loads for Swagger 2 and 12 / 9 → 6 / 2 for OpenAPI 3. Both builds had 2 / 1 yaml parseDocument calls and 2 / 1 full serializations (two dumps on open and one Document.toString on edit). Source-map positions are dependency-specific. One instrumented run failed the job accounting assertion at 20,000 lines. The third job's status was not recorded. A separate complete profile after waiting for import jobs to settle recorded one superseded import job and one successful edit. Failed profiles are excluded from timing.

Each build issued 64 spec PUTs, 64 edit jobs and 64 edit runs. Total API requests were 1,566 → 1,571, including variable polling. Total jobs including imports were 223 → 223, Piscina runs 211 → 209. After 12 same-session navigation/edit cycles and idle GC both retained 24.5 MiB. Sampled highs can miss peaks. These runs cannot establish long-term memory stability.

Cold 1,000-line timings were bimodal. The first 15 pairs gave 255 → 357 ms. A separate check alternating fresh Chromium processes against one published project gave 344 → 343 ms across 24 pairs with exact exports and no writes. The expanded fresh-stack series above still has 18 → 21 samples over 300 ms. No small-contract speedup is claimed. Large synchronous tasks remain.

## P1.2 Swagger preview — 18 December 2026

Compared production builds of `e9a50e7` and the local candidate on the same machine with Chromium, isolated NestJS, PostgreSQL, S3 and Piscina. Use the existing environment setup and separate production output directories. With a fresh workspace for each batch, run the following for each lines/version pair in the table. Repeat with the build arguments reversed and four repetitions. Use distinct output files.

```sh
node scripts/angular-performance-audit.mjs "$state" "$base" swagger "$out" "$lines" "$version" 9 "$candidate"
node scripts/angular-performance-audit.mjs "$state" "$candidate" memory "$memoryOut" sw 10000 tabs
```

The six project pages create the preview only on the active Swagger tab. The session projects form state or the last valid editor document through `resolveSwaggerDoc`. The component waits for the lazy bundle and compares order-sensitive JSON before updating Swagger in place or remounting changed operation groups. The original 400 ms typing delay also applied to the first render. Only this first wait was removed. Subsequent edits retain the debounce. Tag comparison now uses the current document and the previous layout, avoiding two whole-document parses. Destruction cancels scheduled restoration and invalidates late callbacks.

A separate instrumented baseline sample measured synchronous projection / serialization / Swagger mount in ms for increasing sizes, respectively 0.4/0/12.4, 1.6/0.4/27.3, 3.3/0.9/34.9 and 3.8/0.9/33.6. At 20k the two edits spent 3.5/1.4 ms comparing tags, 23.5/15.3 ms cloning the overlay and 7.8/4.6 ms dispatching the update. These timings exclude asynchronous React, layout and paint. The end-to-end measurements below include that work and Angular, without attributing all blocking to Swagger.

Cold uses a new browser context, warm reopens the project in that context. Each observation waits for the expected operation, enabled control, no freeze overlay and paint. The two Ace edits must each save exactly once and match readback after Studio metadata removal. Each warm page showed two DOM mounts, two overlay updates and one host removal including a Linter round trip. These are DOM proxies, not proof of disposal. Component tests independently check bundle calls and cancellation.

13 pairs per fixture (9 + 4, alternating build order). An extra batch interrupted by laptop sleep during a baseline editor click was excluded and repeated in full. Values are median ± median absolute deviation. Timing cells show elapsed / blocking ms (sum above 50 ms per long task). First operation is measured from host creation. DOM counts are host descendants. Heap in MiB is the largest of four stage samples and then post-GC while open, not continuous peak allocation.

| Lines / OAS   | Build | Cold             | Warm             | Edit             | Restore           | First operation | DOM    | Peak sample | Retained |
| ------------- | ----- | ---------------- | ---------------- | ---------------- | ----------------- | --------------- | ------ | ----------- | -------- |
| 1000 / 2.0    | base  | 817.9±5.7/106±1  | 601.6±6.5/22±1   | 902.3±8.8/22±1   | 901.4±4.9/20±2    | 599.5±4.8       | 501±0  | 46.8±2.6    | 18.8±0   |
| 1000 / 2.0    | opt   | 407.3±2.7/107±2  | 214.8±0.5/21±1   | 904±1.1/22±1     | 895±4.4/19±2      | 182.5±1.5       | 501±0  | 32.2±1.4    | 18.8±0   |
| 3000 / 3.0.3  | base  | 942.3±11.1/212±2 | 747.9±0.6/128±1  | 1008±2.4/100±1   | 1003±6.6/96±2     | 609.2±1.8       | 1320±0 | 66.6±3.3    | 23.1±0   |
| 3000 / 3.0.3  | opt   | 524.1±1.6/210±1  | 333.8±13.8/128±1 | 1008.2±5/101±1   | 999.1±9.3/97±1    | 184.9±1.2       | 1320±0 | 76.3±0.3    | 23.1±0   |
| 10000 / 3.1.0 | base  | 1603.3±8.2/781±7 | 1397.8±0.6/667±4 | 1559.7±4.9/593±3 | 1566.7±10.2/593±6 | 626.8±2.3       | 5095±0 | 208.5±2.7   | 71.4±0   |
| 10000 / 3.1.0 | opt   | 1173.4±12/779±5  | 1014.8±0.8/669±3 | 1560.8±6.4/598±2 | 1541.5±14.2/570±9 | 204.2±1.9       | 5095±0 | 219.1±6.3   | 71.4±0   |
| 20000 / 3.1.0 | base  | 1712±11.6/878±4  | 1514.3±0.3/766±1 | 1683.5±6.2/695±3 | 1677.7±7.5/681±6  | 627.6±1.7       | 5601±0 | 133.6±0.5   | 81.4±0.1 |
| 20000 / 3.1.0 | opt   | 1293.6±5.9/880±3 | 1098.4±1.2/765±2 | 1686.7±2.2/695±4 | 1669.2±15.3/684±4 | 208.2±1.6       | 5601±0 | 134±0.6     | 81.4±0.1 |

Cold preview improved by 411–430 ms. No consistent reduction in blocking, edit latency or peak heap was demonstrated. Neither the edit debounce nor long browser tasks have been removed.

During 12 open/edit/leave cycles across four 10k projects with tab switches, both builds ended at 73.8 MiB after GC and eight seconds idle. The last three cycles stayed within 73.7–73.8 MiB. Final page counters were 20,180 → 20,052 nodes and 2,208 → 2,196 listeners. Both snapshots still contained two detached Swagger hosts. Candidate retaining paths included the React Redux context through a container and through a bound configuration accessor retaining the DOM node. No progressive growth was demonstrated. Complete instance disposal remains unverified. No private unmount API was used.

## Angular bundle optimization — 18 December 2026

Compared production output from `520d759` (0.35.7, including #269) with the local candidate on the same host. Angular 21.2.27, Chromium 140.0.7339.186. Keep the 900,000-byte warning and 1,200,000-byte hard budget. The new baseline had **3,365 bytes** left, down from 3,907 in the original audit.

| Resource    |           Raw bytes |        gzip bytes |      Brotli bytes |
| ----------- | ------------------: | ----------------: | ----------------: |
| Initial JS  |   843,079 → 480,755 | 210,149 → 143,866 | 180,498 → 127,473 |
| Initial CSS |   353,556 → 353,556 |   55,492 → 55,492 |   39,529 → 39,529 |
| Total       | 1,196,635 → 834,311 | 265,641 → 199,358 | 220,027 → 167,002 |

Headroom is now **365,689 bytes** (65,689 below warning). Follow static `import-statement` edges from main in Angular's `stats.json` and include the global styles file. Sum emitted file lengths, then compress each separately with Node zlib gzip level 9 and default Brotli. Excludes media, HTML and copied assets. Both builds contain 10 initial JS files and 158 lazy JS files totaling 6,345,108 lazy bytes. No identical input path contributed bytes to multiple JS outputs. This check cannot see inside prebundled vendors.

### Cause and scope

- Both root HTTP interceptors import auth services which use shared response schemas. The contracts barrel emitted `import { z } from 'zod'`. The Angular build kept 454,401 bytes of Zod, including 263,831 bytes of locale code. Using `import * as z from 'zod'` consistently in the 34 schema modules lets the bundler follow the individual exports. The generated namespace now contributes 93,120 bytes, including only English (2,688 bytes). A disposable build changing just the compiled import reproduced the reduction. Both ESM and CommonJS retained 108 exports. A local comparison of 58 schemas on nine sample values across both formats matched in 1,044 checks.
- Other large initial chunks include Angular core/common (190,314 bytes), routing/platform (~90 kB) and forms/UI (~78 kB). Landing, workspace and admin remain route-lazy. Swagger JS (1,410,236 attributed bytes), YAML (97,891) and js-yaml (43,941) remain lazy. Ace loads from local `/ace/` assets on activation with its existing YAML/JSON modes.
- Swagger styles (177,232 attributed bytes) and both Phosphor styles (138,998) remain global. The workspace logo alone is 1,608,568 bytes outside the Angular budget. No CSS sequencing, branding, validation, authentication or lazy-loading boundary changed. No new runtime requests or dependencies are required.

### Browser protocol

Keep separate Angular outputs for each revision after building workspace packages and writing the frontend version. Use the existing isolated environment instructions above. For each fixture run the following, then repeat in a fresh environment with build arguments reversed and a separate output file.

```sh
pnpm --filter @apiora/frontend exec ng build --configuration production --stats-json --output-path "$build"
node scripts/angular-performance-audit.mjs "$state" "$base" bundle "$out" "$lines" "$version" 9 "$candidate"
```

Alternate order within each batch. Each pair uses the same admitted project. Cold opens the authenticated projects list in a new browser context, warm reloads it. Then open the Modeling deep link twice, waiting for a model and an enabled visible Swagger operation, and open Ace in YAML mode each time, checking exact source. Browser transfer sizes include completed resources and navigation, API responses and browser-estimated headers. The local server gzips eligible assets above 1 KiB. These are loopback results, not BPCE network predictions.

Final two isolated batches only. Each size used 18 pairs (9 per order), giving 72 paired startups. Versions in increasing size order were 2.0, 3.0.3, 3.1.0 and 3.1.0. Excluded exploratory batches used earlier instrumentation or overlapped functional tests. An early trace missed Chromium's `v8.evaluateModule` events. The runner now rejects missing evaluation data. Values are median ± median absolute deviation.

| Build | List | Elapsed ms | Evaluation ms | Script ms | Blocking ms | Transfer bytes |
| ----- | ---- | ---------: | ------------: | --------: | ----------: | -------------: |
| base  | cold |  165.5±5.3 |      12.4±0.3 |  25.9±0.7 |         0±0 |  2182631.5±406 |
| base  | warm |   68.7±0.5 |       7.5±0.2 |  11.2±0.3 |         0±0 |        22684±0 |
| opt   | cold | 159.8±10.4 |      11.1±0.3 |  24.5±0.7 |         0±0 |  2115917.5±406 |
| opt   | warm |   68.6±0.7 |       6.2±0.2 |    10±0.3 |         0±0 |        22684±0 |

Evaluation sums CDP script and module evaluation durations. Script is the broader CDP ScriptDuration delta. Blocking sums time above 50 ms per observed long task. The next table gives milliseconds for the whole Playwright project step, first enabled Swagger operation in the DOM with model present, two animation frames later, whole Ace step, and click to two frames after Ace text appeared. Frame marks are rendering proxies. Playwright elapsed times include actionability and polling.

| Lines | Build | Open   |     Project |    Swagger | Project frames |       Ace | Ace frames | Project blocking | Ace blocking |
| ----: | ----- | ------ | ----------: | ---------: | -------------: | --------: | ---------: | ---------------: | -----------: |
|  1000 | base  | first  |   573.3±1.5 |  325.8±8.5 |        339.7±2 | 146.9±0.7 |   80.9±3.8 |        107.5±5.5 |          0±0 |
|  1000 | base  | repeat |    246±15.8 |  149.8±3.9 |      161.8±0.4 |  98.3±0.4 |   49.5±0.2 |           16±1.5 |          0±0 |
|  1000 | opt   | first  |   573.1±8.1 |  324.2±8.8 |      339.4±7.9 | 146.6±0.9 |   78.6±2.8 |          107±6.5 |          0±0 |
|  1000 | opt   | repeat |   245.6±0.9 |  149.5±3.1 |        162±0.4 |  98.3±0.4 |   49.6±0.3 |             15±1 |          0±0 |
|  3000 | base  | first  |   673.1±1.3 | 436.4±10.4 |     454.9±15.4 |  189.4±23 |  104.1±4.3 |        202.5±6.5 |          0±0 |
|  3000 | base  | repeat |   368.1±8.6 |  270.4±3.6 |      283.1±4.1 | 115.5±0.6 |   66.3±0.4 |            111±2 |          0±0 |
|  3000 | opt   | first  |   672.7±1.5 |    428.1±9 |        439.1±2 | 165.6±2.6 |  100.2±3.2 |          199±4.5 |          0±0 |
|  3000 | opt   | repeat |   369.1±8.6 |    271.3±3 |      282.2±5.9 | 115.2±0.4 |   66.4±0.3 |        112.5±1.5 |          0±0 |
| 10000 | base  | first  |  1089.7±0.7 |  802.7±7.8 |     836.7±12.3 | 331.6±1.3 |  178.6±2.8 |            734±7 |         31±1 |
| 10000 | base  | repeat |  925.8±15.8 |  645.7±7.3 |      668.3±7.6 | 298.2±0.5 |  142.7±1.3 |            618±6 |         28±1 |
| 10000 | opt   | first  | 1085.8±13.5 | 799.1±14.3 |     850.8±42.9 | 330.9±1.8 |  179.8±2.4 |         728.5±12 |         30±1 |
| 10000 | opt   | repeat |     925.8±1 |  649.1±5.8 |      673.5±4.8 | 298.3±0.4 |  143.7±2.2 |        618.5±4.5 |         28±1 |
| 20000 | base  | first  | 1164.6±17.8 | 859.2±12.9 |   1031.3±123.6 | 365.2±0.4 |  191.7±2.4 |         804±11.5 |       44±2.5 |
| 20000 | base  | repeat |  1008.3±6.4 |    717±7.1 |      744.8±9.9 | 316.1±1.2 |  161.3±1.7 |          697.5±5 |         36±1 |
| 20000 | opt   | first  | 1172.2±16.1 | 858.4±10.1 |     898.7±27.4 | 365.3±0.4 |    192±1.6 |         812±13.5 |         45±1 |
| 20000 | opt   | repeat | 1007.9±15.3 |  713.3±6.5 |     740.7±11.1 | 316.1±1.1 |    162.5±1 |        696.5±7.5 |         36±1 |

First project transfer increased by 10 bytes at every size (659,133, 702,489, 847,886 and 1,021,704 bytes before). Reopening transferred 23,284 bytes. Ace transferred 124,435 bytes initially and zero on repeat. All transfer MADs for these stages were zero.

**Decision.** Keep the import change for a 362,324-byte reduction and 66,714 fewer transferred bytes on cold list startup. Wall-clock startup differences are within the observed variation. No consistent work shift to first use was measured. A preliminary 50 ms difference on small cached opens did not recur in the final pairs. Large project frame marks were bimodal, particularly at 20k. Do not infer a rendering speedup from them. Large synchronous tasks, the 23.16 kB Modeling component style warning and existing CommonJS warnings remain. See [functional checks](functional-regression.md#angular-bundle-validation--18-december-2026).

## P2.1 — Production assets and Swagger CSS

### Scope and identity

Apiora 0.35.9 at `6228fe85ce27886a4f74552a9847f2c9af27e9ab` versus the same tree with just two production PNGs replaced. SHA-256 of `git diff --binary HEAD -- apps/frontend/public/img/logo.png apps/frontend/public/img/favicon.png` is `06136c105258eb8384dbe36d00e626aad323c37d7f83e7794e94bb4645eb5d8a`. The two production browser directories differed only in those files. Independent documentation edits are outside the build. No dependency, budget, CSP, caching, admission or application code changes.

Apple M4 Pro, macOS 26.5.2 arm64, Node 24.15.0, pnpm 11.24.0, Angular 21.2.28, CLI 21.2.34, Chromium 140.0.7339.186. Frozen lockfile, two Angular build workers, production configuration with stats JSON, real local NestJS, PostgreSQL, S3-compatible storage and Piscina worker. See [functional verification](functional-regression.md#p21--asset-loading).

### Distribution inventory

710 browser files, 34,140,330 → 30,987,689 bytes. All sizes below are bytes. Compression is summed per file with Node zlib defaults. Brotli is an offline comparison. Nginx enables gzip for eligible text resources above 1 KiB and serves PNGs directly. The initial closure is taken from the production build output. Component CSS inside JavaScript is counted once.

| Group                            | Files |                Raw |               Gzip |             Brotli |
| -------------------------------- | ----: | -----------------: | -----------------: | -----------------: |
| Initial JavaScript               |    10 |            481,156 |            144,260 |            127,663 |
| Global CSS                       |     1 |            353,556 |             57,452 |             39,529 |
| Initial total, both builds       |    11 |            834,712 |            201,712 |            167,192 |
| Deferred JavaScript              |   163 |          6,350,750 |          1,815,776 |          1,538,322 |
| Copied Ace files                 |   471 |          9,912,540 |          2,642,799 |          2,225,772 |
| Phosphor font files              |     8 |          7,918,334 |          2,586,647 |          1,498,430 |
| Plus Jakarta Sans                |    48 |            405,896 |            405,528 |            403,213 |
| HTML, version JSON, fallback ICO |     3 |             35,994 |              7,983 |              6,680 |
| API Journey illustration         |     1 |          2,074,591 |          2,075,229 |          2,074,599 |
| Reveal illustration              |     1 |          1,951,624 |          1,952,225 |          1,951,632 |
| Existing small logo              |     1 |             33,755 |             33,676 |             33,617 |
| Landing video                    |     1 |          1,404,998 |          1,400,014 |          1,398,824 |
| Header and footer logo           |     1 | 1,608,568 → 49,529 | 1,583,860 → 49,008 | 1,580,325 → 48,906 |
| PNG favicon                      |     1 | 1,608,568 → 14,966 | 1,583,860 → 14,829 | 1,580,325 → 14,787 |

Across 12 views, two themes and two densities the cold browser requested all initial files, 47 deferred JS files, four Ace files (core, YAML and two themes), two Phosphor WOFF2s (279,124 bytes) and five Latin WOFF2s (60,456 bytes). The landing video loaded on the public page. No observed requests for the illustrations, small logo, remaining font variants or fallback ICO. Unobserved files can serve other languages, browsers, Markdown or routes. No pruning. The docs application has separate static files. README and documentation images were left intact. Two 807-byte emitted chunks also had identical hashes. Their import identities are owned by the bundler.

### Branding decision

The original logo and favicon had the same SHA-256 and were 1,024 × 1,024 RGBA PNGs. The header uses 36 CSS pixels and the footer uses 32. The candidate uses the original artwork resampled with macOS `sips -Z 256` for the logo and `sips -Z 128` for the icon, retaining transparency and PNG encoding at both URLs. The header still has more than 7 source pixels per CSS pixel. No markup, alt text, dimensions or theme selectors changed. The resized raster is not pixel-identical to the source. Full-size lossless WebP was 417,544 bytes. A 256-pixel lossless WebP was 32,926 bytes, saving a further 16,603 bytes at the cost of changing asset references and MIME handling. PNG retains the existing paths and favicon compatibility.

Cold logo body savings are 1,559,039 bytes (96.9%). The extra 1,593,602 bytes saved on disk for the icon are conditional on a separate browser request. Headless Chromium did not request the favicon in the captured routes. Do not add its size to measured page savings.

### Swagger CSS decision

**NO GO for deferral.** The global styles array in `apps/frontend/angular.json` includes Swagger UI 5.32.6 after the application styles. Production stats attribute 177,232 bytes to Swagger, 138,998 to Phosphor regular and fill, and the balance to tokens, components, fonts and application styles. These styles are available before the asynchronous preview JS mounts. The component already uses global encapsulation and a dynamic JS import.

A production trial moved the vendor sheet into the preview component's `styleUrls`, before its overrides. Angular reported 176.32 kB global CSS and 657.48 kB initial total, but rejected the 177.23 kB vendor sheet against the **24 kB** component limit. These are failed-build diagnostics. There is no deployable timing result for that variant. A separate non-injected global entry would need a readiness barrier, ownership across mounts, error handling and lifecycle coordination. The extra complexity and risk to first paint do not justify that path here. The trial was reverted. No timing benefit is attributed to CSS. The retained build keeps first render, 400 ms update debounce, scroll restoration and teardown unchanged.

### Visual checks

Compared 48 baseline/candidate viewport pairs at 1440 × 900 CSS pixels, in light and dark themes at 1× and 2×. The matrix covers public login, admin login, workspace dashboard, Info, Needs, Paths, Modeling, Security, Endpoints, OAS Check, Edit and Diff. Each capture used a fresh Chromium context. The same 1,000-line fixture was used on both sides. The login video was paused at its start and animations disabled for screenshots. No regions were excluded from the primary screenshots.

- The measured header rectangle was unchanged. Logo crop mean absolute RGB differences averaged 0.66 on a 0–255 scale across pairs, with a worst crop mean of 0.86 and a largest single-channel edge difference of 33. Visual review of the rendered light and dark header samples showed the same silhouette and colors. This is downsampling, not a byte-preserving image transformation.
- All six project steps, admin login and dashboard had zero differing pixels outside the logo. Four additional Swagger host pairs were byte-identical. An observer checked the vendor rules were present when the first operation appeared on cold project and Edit loads.
- Seven primary pairs had differences outside the logo. The largest was in the Ace text region of light 2× Edit. A separate set of 16 pairs repeated public login and all three tools after 1.4 seconds of additional settling with the blinking Ace caret hidden for capture only. No channel differed by more than 2/255 outside the logo in this set. This checks settled rendering, not frame-by-frame equivalence during editor initialization. Browser chrome, native favicon rendering, non-Chromium engines and densities above 2× were not photographed.

### Browser measurements

Both builds used the same local HTTP harness and the same API with synthetic data. Each route and fixture had six paired repetitions per build, alternating AB and BA. Cold means a new context and warm means a second navigation in the same context. Measurements were taken separately from visual captures and after the regression processes stopped. Public and admin login measure the page becoming available, not password submission. Authenticated screens start with a local workspace session. OAS Edit starts with a valid 1,000-line draft. The four project rows are direct Modeling deep links to identical OpenAPI 3.0.3 fixtures per pair. Timings use unthrottled loopback.

The harness proxied real API calls and served production files with gzip for eligible text above 1 KiB, immutable hashed files and ETag revalidation for unversioned assets. This models the Nginx cache classes without running the deployment ingress. Static body counts exclude the navigation HTML, runtime config, API traffic and headers. A 304 counts as a request with zero body bytes. The browser was not routed through a CDN. Local results cannot predict WAN elapsed time.

Tables show baseline → candidate medians with inclusive [p25–p75] where the rounded quartiles differ. Startup runs through the view-specific ready selector, decoded brand image, ready fonts and two animation frames. The project endpoint requires both the model list and an operation control. Preview time starts at navigation and ends two frames after a styled operation appears. Reopen measures a Linter → Swagger remount on the warm page. Blocking sums the excess over 50 ms for observed main-thread long tasks through readiness. Heap is Chromium used JavaScript heap at that point, excluding native image surfaces, and is sensitive to GC.

| Route     |                           Cold ms |                       Warm ms |  Cold static kB | Cold files | Warm files |
| --------- | --------------------------------: | ----------------------------: | --------------: | ---------: | ---------: |
| login     |        109 [103–113] → 96 [94–98] |       67 [66–67] → 66 [64–67] | 3433.0 → 1874.0 |    23 → 23 |      3 → 3 |
| admin     |        101 [90–106] → 91 [84–100] |       66 [63–68] → 66 [65–67] |  2011.2 → 452.1 |    22 → 22 |      2 → 2 |
| dashboard |      114 [110–120] → 107 [97–111] |       81 [80–82] → 80 [69–82] |  2214.1 → 655.1 |    32 → 32 |      2 → 2 |
| check     |     158 [157–161] → 152 [146–157] |       80 [80–91] → 81 [79–82] |  2213.1 → 654.1 |    40 → 40 |      5 → 5 |
| edit      |     386 [378–387] → 381 [377–385] | 172 [164–174] → 171 [166–172] | 2617.3 → 1058.2 |    39 → 39 |      5 → 5 |
| diff      |     111 [102–118] → 108 [104–115] |       66 [65–67] → 66 [65–66] |  2205.1 → 646.1 |    35 → 35 |      5 → 5 |
| 1000      |     476 [470–479] → 480 [477–482] | 209 [204–246] → 231 [205–256] | 2688.4 → 1129.3 |    48 → 48 |      2 → 2 |
| 3000      |     577 [576–578] → 576 [567–588] | 317 [309–322] → 324 [320–349] | 2688.4 → 1129.3 |    48 → 48 |      2 → 2 |
| 10000     |     927 [917–939] → 927 [925–928] | 711 [706–732] → 727 [720–728] | 2688.4 → 1129.3 |    48 → 48 |      2 → 2 |
| 20000     | 997 [995–1006] → 1009 [1000–1010] | 791 [791–793] → 792 [791–792] | 2688.4 → 1129.3 |    48 → 48 |      2 → 2 |

| Route |               Cold preview ms |               Warm preview ms |                     Reopen ms |
| ----- | ----------------------------: | ----------------------------: | ----------------------------: |
| 1000  | 370 [364–376] → 363 [360–365] | 172 [170–177] → 172 [171–173] |  139 [133–162] → 123 [95–147] |
| 3000  | 472 [467–476] → 476 [467–476] | 286 [284–290] → 287 [284–291] |           168 → 168 [167–168] |
| 10000 | 858 [845–864] → 854 [850–857] | 677 [675–679] → 684 [679–689] |           165 [163–192] → 184 |
| 20000 | 932 [927–935] → 935 [925–938] | 752 [751–753] → 750 [747–758] | 184 [183–206] → 209 [201–218] |

| Route     |              Cold blocking ms |              Warm blocking ms |                    Cold JS heap MiB |                    Warm JS heap MiB |
| --------- | ----------------------------: | ----------------------------: | ----------------------------------: | ----------------------------------: |
| login     |                         0 → 0 |                         0 → 0 |                           6.1 → 6.1 |                           8.3 → 8.3 |
| admin     |                         0 → 0 |                         0 → 0 |       5.8 [5.8–5.9] → 5.9 [5.8–5.9] |                           9.8 → 9.8 |
| dashboard |                         0 → 0 |                         0 → 0 |                           6.2 → 6.2 |                           9.2 → 9.2 |
| check     |                         0 → 0 |                         0 → 0 |       8.2 [8.2–8.3] → 8.3 [8.2–8.3] |                         12.0 → 12.0 |
| edit      |       71 [70–73] → 72 [71–73] |                         0 → 0 |             16.8 [16.7–16.8] → 16.2 | 14.8 [14.8–14.9] → 14.8 [14.8–14.9] |
| diff      |                         0 → 0 |                         0 → 0 |       8.1 [8.0–8.1] → 8.1 [8.1–8.3] |             11.7 → 11.7 [11.7–11.8] |
| 1000      |       90 [88–92] → 90 [87–94] |       11 [10–12] → 11 [10–11] |                         19.3 → 19.3 |                         18.3 → 18.3 |
| 3000      | 186 [184–187] → 188 [184–191] | 106 [105–107] → 106 [104–107] | 26.5 [26.4–26.5] → 26.5 [26.4–26.5] |             41.9 → 42.0 [41.9–42.2] |
| 10000     | 526 [516–529] → 519 [518–526] | 422 [421–429] → 429 [426–442] | 48.1 [48.0–48.2] → 48.1 [48.0–48.1] | 73.4 [63.0–86.6] → 87.9 [87.7–88.1] |
| 20000     | 598 [596–602] → 598 [595–602] | 492 [488–498] → 488 [481–491] | 55.0 [54.9–55.0] → 55.0 [54.9–55.0] | 77.4 [77.1–84.8] → 77.3 [57.0–84.5] |

Across the 60 cold pairs, every static response sum fell by exactly 1,559,039 bytes. No request was eliminated. The public page still fetched the 1,404,998-byte video. The favicon body is excluded throughout. Warm requests to the logo and version metadata, and to Ace or the movie where present, were all 304s. Hashed resources were reused. The initial JS and CSS bytes and their critical path were unchanged.

For the 60 navigations per build per cache state, median cumulative unexpected shift was 0.00119 cold and 0 warm on both builds. Maxima were 0.05844 and 0.03660 respectively. This short-window sum is a diagnostic rather than a field Core Web Vitals result. Browser requests, CLS, timing, blocking and JS heap distributions by route are supplied with the local measurements.

The cold public login median moved from 109 to 96 ms and the dashboard from 114 to 107 ms. Project timings were mixed, including 997 → 1,009 ms at 20,000 lines. These are local observations with small samples. No general elapsed-time, memory or main-thread improvement is established. Every timed first operation had the vendor rules present and the expected flex layout. Browser navigation from a 1,000-line project through the list to a 3,000-line project preserved a single preview host and one stylesheet link in both builds.

### Independent check of preview variability

The first series showed a 25 ms higher median reopen time at 20,000 lines and a higher warm heap sample at 10,000. A separate alternating run used 12 fresh pairs per size with the same procedure. Both series are retained. The difference between the two marginal medians is sensitive to the distribution of frame waits. The median of within-pair differences in the second series was −0.05 ms at 10,000 and +0.25 ms at 20,000. Seven of twelve 20,000-line pairs were slower. First cold preview medians at 20,000 were both 928 ms. The signal does not establish a consistent preview regression or guarantee identical latency. There is no stylesheet or JavaScript delta.

| Route |                        Cold ms |                       Warm ms |  Cold static kB | Cold files | Warm files |
| ----- | -----------------------------: | ----------------------------: | --------------: | ---------: | ---------: |
| 10000 |  930 [929–937] → 930 [928–934] | 719 [712–726] → 712 [710–718] | 2688.4 → 1129.3 |    48 → 48 |      2 → 2 |
| 20000 | 996 [995–1001] → 996 [996–997] | 795 [794–796] → 793 [780–796] | 2688.4 → 1129.3 |    48 → 48 |      2 → 2 |

| Route |               Cold preview ms |               Warm preview ms |                     Reopen ms |
| ----- | ----------------------------: | ----------------------------: | ----------------------------: |
| 10000 | 863 [861–866] → 859 [857–865] | 682 [675–689] → 685 [680–691] | 184 [179–188] → 184 [184–189] |
| 20000 | 928 [926–933] → 928 [924–932] | 757 [750–758] → 758 [754–763] | 201 [190–218] → 218 [184–219] |

| Route |              Cold blocking ms |              Warm blocking ms |                    Cold JS heap MiB |                    Warm JS heap MiB |
| ----- | ----------------------------: | ----------------------------: | ----------------------------------: | ----------------------------------: |
| 10000 | 530 [529–534] → 530 [529–532] | 427 [424–428] → 426 [424–430] | 48.1 [47.9–48.2] → 48.1 [48.0–48.2] | 87.7 [80.6–88.3] → 82.8 [63.0–88.2] |
| 20000 | 595 [593–598] → 596 [592–598] | 489 [484–497] → 489 [488–494] | 54.9 [54.9–55.0] → 54.9 [54.9–55.0] | 82.2 [76.9–87.3] → 76.8 [69.8–79.8] |

**GO for the two graphical assets.** The cold logo transfer reduction is deterministic across all measured views. Keep the existing CSS strategy. To reverse the graphical change independently, restore only the frontend public logo and favicon from the baseline. No generated distribution or confidential fixture is required in source control.

## P2.2 editor interactions

Baseline `b27df7171ae881fd40e0d8b26168e2a90eb455da`. The [functional report](./functional-regression.md#p22-editor-interaction-candidate) identifies the measured candidate and records the backend test isolation fix.

### Method

Use two isolated local review environments with real API, PostgreSQL, object storage and worker. Build both Angular trees in production mode. Use a fresh Chromium 140 context per project at 1480 × 960 and wait for Modeling and Swagger. Alternate baseline first and candidate first for four pairs per size. Each pair imports byte-identical YAML checked by digest. Start with the audit runner's model fixture, put a comment on line one and remove one padding line. Use 3.1, 3.0, Swagger 2.0 and 3.1 in order. Even-numbered runs starting at zero use the original single route. Odd runs replace five padding lines per added GET with up to 300 operations (one per 40 lines). Keep up to 500 generated models, nested properties, internal and recursive references, Unicode, anchors and aliases. Contract length includes padding. The matrix samples shapes and versions together and does not isolate a version effect.

Open Code Editor, focus the first comment and wait for pending promotions to finish. Press x, type abcdefghij at a requested 15 ms spacing and paste the complete replacement from the browser clipboard over Select All. Separate the three phases by acknowledgement and current publication plus 450 ms, or 1.4 seconds and unchanged readback for refused writes. Check the exact Ace text, trusted paste event and stored marker. Use the trusted keydown or paste timestamp through two animation frames as a presentation proxy. This includes frame alignment and cannot measure physical display time. Native paste replaces the selection in two Ace deltas. Driver text insertion timings from older audits are excluded.

At exactly 20,000 lines each build kept the draft local when private metadata would exceed admission. The unchanged server source was checked after each action. A separate recovery paste removed 100 comment lines for models or 8,000 for the operations shape. Saved representations contained 19,948 and 19,248 lines respectively. Keep this recovery separate from the exact 20,000-line form round trip. Earlier probes timed out waiting for writes after removing only 20 or 100 lines on shapes needing more space. A preliminary run also saw two superseded candidate jobs during import promotion overlap with no extra executions. The final protocol waits for promotions before typing and counts only jobs for revisions above one. The overlap remains a limitation of any broader claim about job parity.

### Presentation

Each cell gives baseline → candidate median/p95 in milliseconds, nearest-rank percentiles. Per build and size there are four opens, four single keys, 40 burst keys in four clusters and four native pastes. The opening time includes the driver click through paint. With four observations p95 is the maximum.

| Lines  | Open              | Single key            | Burst key             | Burst interquartile range | Native paste          |
| ------ | ----------------- | --------------------- | --------------------- | ------------------------- | --------------------- |
| 1,000  | 128/140 → 118/131 | 27.3/31.5 → 25.6/29.7 | 26.7/32.4 → 23.8/33.0 | 23.2–30.2 → 20.2–28.7     | 21.1/22.6 → 23.8/25.9 |
| 3,000  | 166/178 → 152/163 | 28.4/31.5 → 26.9/29.0 | 25.3/37.0 → 24.1/34.4 | 22.6–34.3 → 19.5–27.8     | 22.5/28.4 → 20.8/23.8 |
| 10,000 | 331/381 → 325/381 | 61.7/68.2 → 24.9/35.0 | 33.1/53.6 → 23.9/33.3 | 31.2–35.4 → 20.8–27.6     | 62.3/68.8 → 26.0/33.9 |
| 20,000 | 363/425 → 366/436 | 71.8/80.0 → 24.1/27.9 | 42.5/46.5 → 22.9/32.4 | 39.5–44.8 → 21.0–26.4     | 47.5/50.0 → 29.0/30.2 |

### Work through settlement

Browser task duration is a main-thread CPU proxy. Task time and blocking above 50 ms are medians of the three combined interaction windows per project, excluding opening and recovery. Long-task count and cumulative duration span all four projects. Heap is the maximum frame sample of used JS heap in MiB. Acknowledgement starts at action dispatch including burst delivery and ends at the successful PUT response. It includes the recovery write at the upper boundary. Each side had identical PUT, job and Spectral execution totals and matching diagnostic totals for every paired publication. Zero page errors and zero blocked requests.

| Lines  | Task ms     | Burst task ms | Blocking ms | Long tasks / ms   | Peak MiB  | Ack median/p95 ms     | Writes per build |
| ------ | ----------- | ------------- | ----------- | ----------------- | --------- | --------------------- | ---------------- |
| 1,000  | 667 → 648   | 249 → 223     | 69 → 76     | 12/875 → 12/897   | 55 → 51   | 1048/1262 → 1049/1202 | 12               |
| 3,000  | 1132 → 1034 | 449 → 361     | 335 → 342   | 22/2435 → 20/2371 | 85 → 74   | 1192/1430 → 1182/1335 | 12               |
| 10,000 | 2588 → 2406 | 1039 → 858    | 1433 → 1429 | 28/7179 → 32/7354 | 238 → 176 | 1694/2093 → 1638/1835 | 12               |
| 20,000 | 2652 → 2356 | 1129 → 829    | 1690 → 1663 | 30/8241 → 28/8057 | 330 → 294 | 1678/1761 → 1648/1726 | 4                |

### Attribution and decisions

Separate production builds with source maps and precise function coverage measured one model-heavy 3.1 burst per size. Each had ten local structural checks → one, 18 parseDocument calls → nine, 12 document-to-JS conversions → three, zero Document.toString calls and four js-yaml dumps on both sides. The loader ran 21 times on both sides except 19 at 20,000. These are entry-point counts including fragments. Four dumps are an upper bound on full YAML serializations, since coverage alone cannot determine argument size.

| Lines  | Computed producer recomputations | View refreshes | Template calls | DOM mutation records |
| ------ | -------------------------------- | -------------- | -------------- | -------------------- |
| 1,000  | 39 → 39                          | 115 → 115      | 49 → 49        | 2473 → 2453          |
| 3,000  | 39 → 42                          | 112 → 112      | 47 → 47        | 2472 → 2450          |
| 10,000 | 42 → 38                          | 115 → 113      | 49 → 48        | 2467 → 2260          |
| 20,000 | 22 → 22                          | 109 → 109      | 45 → 45        | 2463 → 2442          |

1. **GO for review of coalesced local annotations.** The first 3,000-line trace showed a structural check per key. A per-editor 120 ms trailing timer removes nine discarded checks. A replacement cancels pending work, clears obsolete markers and invalidates the resolver immediately. Empty and oversized documents bypass parsing. The workbench avoids rewriting an already empty console. External replacement validates immediately and destruction cancels the timer. Draft emission, admission, save scheduling and navigation flush remain synchronous where they were synchronous before. Local errors now appear after a quiet interval. Isolated keys and pastes still pay for one check later. Burst task time drops by 300 ms at 20,000 and recovery task time stays near 837 → 833 ms. Small-input paste and some long-task counts worsened. There is no general blocking-time win.
2. **NO GO for further rendering or serialization changes.** Substantial work remains after typing, including form projection and preview. No isolated evidence justifies changing AST ownership, preview invalidation or list rendering. Angular counts are limited to mapped functions. DOM mutation records include Ace and preview activity.
3. **NO GO for caching editor text.** Median 25 wrapped Ace getValue calls per three-action sequence on both builds cost 0.8 → 0.7, 1.6 → 2.0, 4.5 → 5.6 and 7.4 → 7.6 ms by increasing size. This excludes internal session reads. The stale-text risk outweighs the measured cost.

### Exploratory controls

Single paired driver-to-paint observations in ms, excluded from the latency matrix. On 1,000 lines, multiline paste took 26 → 27, deletion of 500 lines 30 → 28, undo 29 → 31, redo 29 → 30, search and replace 89 → 95 and immediate close 111 → 115. Readback retained the replacement. Model filtering took 37 → 35, selection 64 → 63, details 73 → 82, property save action 109 → 109, model movement 28 → 28, route rename 80 → 80 and path movement 62 → 48. On a separate operation fixture, request and response searches took 32 → 32 and 31 → 31, inline schema edits 174 → 145 and 140 → 143, and changing a query parameter in Ace 236 → 156. The stored parameter name was verified. These exploratory observations overlapped other checks and cannot establish a speedup.

The production interaction suite recorded 17 ms p95 over 60 model scroll frames, zero above 25 ms, nested selection 71 ms, property drag 222 ms, add/remove 157/164 ms, rename 131 ms, annotation activation 64 ms and diagnostic activation 63 ms. Pending project changes, delayed saves, invalid recovery, stale diagnostics, ruleset switches, preview recreation and immediate actions are correctness checks. They have no paired latency claim.

**GO for review** after the complete default gate and two additional backend E2E runs passed. Keep the two frontend edits and browser regression together for reversal. For the Memory & Lifecycle Audit, compare retained heap after forced collection across repeated open, edit, close and project switches. Inspect detached Ace nodes, annotations, timeout closures, revision-bound resolvers, preview DOM and subscriptions. Frame peaks do not establish retention or leaks.

## P2.3 memory and lifecycle

### Reproduction and safeguards

Use baseline `bb97cecc737ea3d5cfe2e4f815a5c92a5b454eca` and the [candidate fingerprint](./functional-regression.md#p23-lifecycle-regression). The local host had 12 logical CPUs and 24 GiB RAM. Node 24.15.0, pnpm 11.24.0, Playwright 1.66.1, Chromium headless 161.0.8219.4, production Angular at 1480 × 960 and two build workers. Use the existing isolated review launcher, local NestJS, PostgreSQL, S3-compatible storage, one Piscina thread and Spectral. No production telemetry or data was used.

Use the production audit script's session, fixture, import, publication and snapshot helpers. Import deterministic 1,000 / 3,000 / 10,000 / 20,000-line documents in that order using OpenAPI 3.1 / 3.0 / Swagger 2.0 / OpenAPI 3.1. Use up to 500 schemas with nested objects, repeated and recursive references, an anchor and alias. For the second and fourth shapes replace five comment lines per additional GET operation, one per 40 lines capped at 300. Keep line count and admission checks. Separately generate 350 / 2,200 / 10,500 single-line properties without descriptions for the diagnostic workload.

Keep each SPA context alive. Start at the project list, observe a cold checkpoint and exclude cycle zero as warm-up. Compare 100 idle intervals after one visit, 100 reopens of one project and 100 additional distinct projects. The latter uses history and popstate navigation to the real project route because the list search only saw the loaded subset. Use actual step links and controls inside projects. Return to the list after opening Modeling, Ace, Linter and Swagger. Capture checkpoints at 0, 5, 10, 25, 50, 75 and 100, again after eight seconds and after logout. Stop on uncaught page errors, unexpected destinations, retained heap above 650 MiB, 500,000 nodes, 100,000 listeners, sampled used heap above 1,200 MiB or three successive cycles over 25 s or with tasks over 5 s.

Settle 1.2 s, record used and allocated JS heap, request two diagnostic collections, then read heap and DOM counters. Sample allocations at 64 KiB intervals. Count outstanding browser timeout and interval IDs in an injected harness. These include library timers and exclude animation frames. Record long tasks and requests, and sample summed browser-process RSS before snapshots. RSS may double-count shared pages. Use heap graph node names, property signatures and non-weak paths to roots. Optimized class names are unstable, so component and document counts are proxies. Snapshot native nodes include non-elements. No collection calls or instrumentation ship in the application.

### Confirmed late initialization

Block only the local Ace script in a fresh context. Alternate the project code and form tabs or navigate between standalone Check, Edit and the list. Destroy all mounts while the script is pending. Release it once, leave the editor, settle and collect again. Pending promises temporarily own their continuations. The baseline then initialized each destroyed view after teardown had already run. Window resize listeners retained workbenches through callback contexts and the elements object. Standalone theme observers retained editor containers through document-root mutation registrations. Every obsolete editor retained an undo stack after rest and logout.

Both components now check the injected destruction state immediately after awaiting the loader. No active editor is reset. The two guards can be reverted independently. Existing cleanup still owns editor destruction, resize and theme observers, splitter and window listeners, validation and change timers. The standalone component disables syntax workers. The project workbench delegates mode cleanup to Ace. No worker policy, save flush, pointer handling, marker or diagnostic logic changed.

Values are baseline → candidate after rest. Each 10-mount cell is a median of three fresh sessions. Larger stress stages are single pairs. Counts are detached Ace mounts, not all detached DOM nodes.

| Surface    | Closures | Detached Ace | Used MiB    | DOM nodes      | Listeners    |
| ---------- | -------: | ------------ | ----------- | -------------- | ------------ |
| Project    |       10 | 10 → 0       | 25.7 → 20.6 | 4,953 → 3,274  | 1,094 → 332  |
| Project    |       25 | 25 → 0       | 27.2 → 20.7 | 4,789 → 3,274  | 1,658 → 332  |
| Project    |       50 | 50 → 0       | 35.2 → 22.9 | 7,393 → 4,353  | 3,214 → 563  |
| Project    |      100 | 100 → 0      | 46.9 → 23.2 | 10,447 → 4,353 | 5,864 → 563  |
| Standalone |       10 | 10 → 0       | 16.3 → 14.1 | 2,850 → 662    | 1,255 → 230  |
| Standalone |       25 | 25 → 0       | 19.9 → 15.0 | 6,423 → 662    | 2,922 → 230  |
| Standalone |       50 | 50 → 0       | 25.2 → 15.5 | 12,410 → 662   | 5,875 → 230  |
| Standalone |      100 | 100 → 0      | 35.3 → 16.0 | 24,360 → 662   | 11,650 → 230 |

Ten-closure project heap ranges were 23.7–25.7 → 20.5–20.6 MiB. Standalone readings matched their medians at displayed precision. In three further alternating pairs of ten, project switch median/p95 was 116.6/118.6 → 116.6/118.5 ms, standalone 183.4/283.5 → 183.5/282.5 ms. Release through paint medians were 113.1 → 56.6 and 58.6 → 50.6 ms. Long tasks across the three runs totaled 216 → 0 and 190 → 186 ms. Requests inside the measured windows were 13 → 1 and 69 → 67 per run. Obsolete initialization no longer requests the same editor resources. No writes were required. These results concern a delayed first load only.

### Ownership and project rotation

| Post-GC MiB             | Cold | Warm |   10 |   25 |   50 |  100 | Logout |
| ----------------------- | ---: | ---: | ---: | ---: | ---: | ---: | -----: |
| Warm idle control       |  5.1 | 21.7 | 21.7 | 21.7 | 21.7 | 21.7 |   21.8 |
| Same project, baseline  |  5.1 | 21.5 | 25.5 | 25.9 | 29.0 | 29.6 |   29.6 |
| Same project, candidate |  5.1 | 21.5 | 27.9 | 25.9 | 29.0 | 27.1 |   27.1 |
| Distinct, baseline      |  5.6 | 21.5 | 28.9 | 32.7 | 34.6 | 39.0 |   27.6 |
| Distinct, candidate     |  5.6 | 21.5 | 28.9 | 32.7 | 34.7 | 39.1 |   27.7 |
| Candidate mixed edits   |  5.1 | 25.2 | 28.7 | 29.4 | 30.3 | 30.1 |   29.7 |

Ordinary repeated visits retained two or three Swagger hosts and one or two detached editor mounts. A shortest path linked the host through the rendering container, fiber alternates, React context and the global React/Redux context map. Controller references, render-generation cancellation and scroll timers were reviewed. Detached hosts alone do not prove an active subscription. No progressive per-mount growth appeared in the main repeat run. Leave Swagger, stylesheets and preview customization unchanged. A diagnostic control that also enumerated detached nodes accumulated inspector-owned references (14 hosts and 112.7 MiB by 50). Its snapshot exceeded the Node string limit at 75. Exclude that control from application estimates.

Project session entries, server specs and acknowledged YAML tracked distinct projects. The server-spec map reached 101 keys including warm-up and returned to zero on logout. The one-project workspace store and single modeling document are separate. The modeling document map was empty at list checkpoints. Root state clears on logout and login. A second authenticated workspace could not see the previous synthetic project. Detached library graphs can still retain previous content in memory. Logical isolation does not establish immediate erasure.

**Defer session eviction.** The cross-project cache has no measured fixed cap. It saves refetches when revisiting a project. A future policy could release only clean server-backed projections after successful departure when the acknowledged text, revision and persistence queue agree. Pin active revisions, pending writes, conflicts, unsaved text and oversized drafts. Require explicit evidence on revisit requests and parse cost before changing ownership. The page-local serial queue, unload guard and navigation flush remain unchanged.

In the mixed session, repeat native paste, immediate Check, Edit, invalid replacement and navigation, alternating project paste and rapid keys. Every fifth cycle includes undo/redo and an invalid edit on a second project. After correcting the probe to await route activation, all 101 edits including warm-up were present on readback with 101 PUTs. The other project stayed at revision one. Three short-lived timers at the list returned to zero after rest. No new dependency, parser, queue, cache identity or admission limit was introduced.

### Diagnostic pagination

The existing warning rule yielded one issue per property. The largest admitted input was 356,534 UTF-16 units. Open the panel twice per project, first from the form and then with Ace open. Scroll three times, filter warnings, navigate with Ace, close and switch projects. Each pass fetched one initial page, three additions and one filtered page. The six-step gate covers navigation with the editor closed and open.

| Total  | First / reopened ms | Six additional pages, range ms | Filter ms | Jump ms | DOM elements at 20 / 80 / filtered |
| ------ | ------------------- | ------------------------------ | --------- | ------- | ---------------------------------- |
| 350    | 207 / 125           | 111–130                        | 64–66     | 79      | 379 / 799 / 379                    |
| 2,200  | 310 / 122           | 112–122                        | 64–65     | 80      | 387 / 807 / 387                    |
| 10,500 | 1,130 / 120         | 111–115                        | 61–66     | 78      | 387 / 807 / 387                    |

At 10,500 issues used heap rose from 110.5 to 111.8 MiB while paging the first 80. Opening and restoring the large preview cost around a second. Only the first four pages were profiled. The controls demonstrate incremental rendering and filter reset, not bounded memory after scrolling every page. The panel cancels obsolete page subscriptions and uses publication identity. Keep pagination unchanged.

### Sustained sessions

One production session per build ran for 3,622 seconds including final settling. Every 36 seconds, rotate four projects, visit all six journey steps, activate Ace, Linter and Swagger, then return to the list. Replace the version with a native clipboard paste on the three smaller shapes and verify saved content and current publication. Keep the 20,000-line case read-only in this series. The separate boundary gate covers exact writes. Cycle timings include rendering, saves and publication waits but exclude pacing and checkpoint collections. Browser sessions overlapped other local probes. The reference workspace also hosted the inspector control. Treat small differences as descriptive.

| Cycle and last size | Baseline used / allocated MiB | Candidate used / allocated MiB | Candidate nodes / listeners | Detached Swagger / Ace mounts |
| ------------------- | ----------------------------- | ------------------------------ | --------------------------- | ----------------------------- |
| Cold list           | 5.2 / 5.8                     | 5.1 / 5.6                      | 536 / 88                    | 0 / 0                         |
| Warm, 1k            | 24.0 / 24.9                   | 24.0 / 24.6                    | 3,273 / 560                 | 2 / 1                         |
| 10, 10k             | 52.0 / 54.0                   | 51.9 / 53.8                    | 14,909 / 1,153              | 3 / 2                         |
| 25, 3k              | 47.9 / 49.8                   | 47.9 / 50.0                    | 8,777 / 1,060               | 3 / 2                         |
| 50, 10k             | 50.1 / 52.3                   | 53.3 / 55.3                    | 14,909 / 1,153              | 3 / 2                         |
| 75, 20k             | 103.6 / 106.8                 | 103.5 / 106.6                  | 33,931 / 4,180              | 2 / 1                         |
| 100, 1k             | 39.2 / 41.5                   | 39.1 / 41.3                    | 3,276 / 560                 | 2 / 1                         |
| Signed out          | 34.0 / 36.3                   | 33.8 / 36.1                    | 3,192 / 512                 | 2 / 1                         |

The warmed candidate had 2,481 detached native nodes. It reached 29,806 after the operation-heavy 20k project and returned to 2,481 after cycle 100. One stylesheet link remained throughout. Project editor signatures ranged from one to two, YAML directives from one to two, and settled undo-stack signatures stayed at zero. Sampled list checkpoints had no outstanding application timeouts or intervals. Four distinct server snapshots remained until logout. The larger transient graph tracks the previous contract. Compare 10 with 50 and warm with 100 rather than extrapolating from 75 alone.

Across 100 cycles the baseline → candidate median was 5.78 → 5.72 seconds, interquartile range 3.62–7.93 → 3.59–8.68 seconds and p95 10.20 → 9.80 seconds. Long tasks totaled 1,667 / 348.5 seconds → 1,645 / 349.8 seconds. Maximum duration was 953 → 1,122 ms. Cycle-end JS heap peaked at 422.5 → 398.4 MiB. Maximum sampled browser RSS was 1,385 → 1,469 MiB including profiler activity. The 100 cycles generated 3,141 → 3,138 browser requests. Both sessions recorded 78 spec PUTs, including three beyond the 75 explicit replacements. The source of those three was not isolated. Each cohort had 86 successful jobs and 86 Spectral runs including setup. No extra writes or runs were measured on the candidate. No general speed or RSS reduction is claimed.

### Service observations

Sample local process RSS and heap every five seconds and event-loop delay at 20 ms resolution. Use the existing pipeline trace for per-task thread heaps, storage calls and recycling. Sample database counters every two seconds during the mixed workload. These shared figures include both builds, observers and burst experiments. They do not establish production capacity or attribute server differences to frontend code.

| Process, 793 samples each   | RSS median / peak MiB | JS heap used median / peak MiB | Allocated median / peak MiB | Median interval p99 delay |
| --------------------------- | --------------------- | ------------------------------ | --------------------------- | ------------------------- |
| Backend                     | 221.5 / 461.3         | 74.5 / 259.6                   | 143.7 / 352.7               | 22.2 ms                   |
| Consumer including pool RSS | 353.7 / 449.6         | 20.4 / 51.9                    | 25.9 / 157.3                | 22.1 ms                   |

The last minute's median used heap was 74.9 and 18.2 MiB respectively. Worker-local heap medians ranged from 107.0 to 112.8 MiB on the five complete thread lifetimes. Peak was 189.5 MiB. Each completed 200 tasks and recycled. The sixth completed 158. All 1,158 jobs succeeded. The compiled cache held one entry in this workload with 1,152 hits and six cold loads. The configured per-thread cap is four. Traces recorded 1,158 bundle reads, 1,056 snapshot reads and 102 other object reads with matching body events. These are worker reads, not a bucket-wide inventory.

A separate run made 100 selections across three historical rulesets, checking current engine, spec revision, active ruleset version, diagnostic code and rejection of the obsolete publication. Three cold executions and 97 hits returned the repeating totals 20, 12 and 9. An initial one-scenario wrapper completed all selections but failed the runner's 20-scenario cardinality check. The expanded run then passed all 20 scenarios with the same 100 selections. The standard gate was also run unchanged.

Database connections across 1,796 samples had median five, peak 16 and final four. Up to three queued and one running job were sampled. Maximum recorded creation-to-start time was 4.66 seconds. Separately, creation promotions accumulated during import bursts. The sampled backlog peaked at 297 and drained to zero with no read failures. The longest completed creation promotion took 2,972 seconds. The relint scheduler polls every five seconds. This deserves separate service throughput investigation. A backend event-loop interval also reached 4,010 ms. Attribution requires a dedicated trace. Neither observation justified changing architecture or tuning in this audit.

### Decision

**GO for the two Ace lifecycle guards.** No additional optimization for Swagger, eviction, diagnostics or service configuration. The evidence supports a specific late initialization leak. It does not show progressive accumulation per ordinary remount or per saved revision. Distinct-project state is session-scoped and grows with project count. Long tasks and promotion latency remain risks.

For P3 Final Performance Qualification, isolate browser runs from parallel builds, repeat the largest preview with a matched idle control, separate retention by last document shape, and measure promotion completion independently of lint acknowledgement. Investigate event-loop outliers and the three extra writes per hour before setting capacity targets. The current evidence does not certify high-volume import throughput.
