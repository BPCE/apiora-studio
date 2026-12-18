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
