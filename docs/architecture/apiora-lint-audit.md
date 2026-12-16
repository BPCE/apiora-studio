# Apiora Studio lint technical audit

Date: 16 October 2026. Repository: `apiora-studio`. Audited local revision: `3ace7fb8b8041a16f5ef0522eb846830663203cd`.

## Scope and conventions

Apiora Studio is a collaborative OpenAPI contract editor. YAML is saved, then analyzed in the background by Spectral. This audit examines possible causes of diagnostic differences between environments and the proposed extraction into `apps/linter`.

Read-only static analysis of sources, local `dist` artifacts, available rulesets and some installed dependencies. No build, test, Git import or deployment access performed. No code changed, no commit or push. Proposed tests are not executed tests. No performance measurement is claimed. This report is the only file produced by the audit.

Paths are relative to the repository root; line ranges are inclusive. The `dist` artifacts and caches described are those observed locally: they do not prove deployment state.

**CONFIRMED**: mechanism established by reading code or artifacts, without evidence of its involvement in the incident. **SUSPECTED**: plausible mechanism whose manifestation must be reproduced. **UNVERIFIED**: missing execution or environment evidence.

**P0**: blocking prerequisite for investigation/migration; no P0 incident demonstrated. **P1**: diagnostic integrity, freshness or reproducibility. **P2**: robustness or conditional case.

## 1. Executive summary

| Priority       | Finding                                                                                                    | Status                             | ID      |
| -------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------- |
| P1             | Sources create one worker per analysis; local `dist` exports contain a persistent pool absent from sources | CONFIRMED locally                  | A01     |
| P1             | A Git branch can indefinitely retain an old cached commit                                                  | CONFIRMED                          | A02     |
| P1             | Catalogue preset copies do not follow cache content changes, including Needs                               | CONFIRMED                          | A03     |
| P1             | An old result can replace the pending state of a recent save; no revision check                            | CONFIRMED                          | A04     |
| P1             | Contract and bundles read through mutable paths without coordination with writes                           | CONFIRMED missing guarantee        | A05/A06 |
| P1             | Volatile process-local scheduler without durable recovery or exclusion across replicas                     | CONFIRMED                          | A07     |
| Conditional P1 | Path-keyed instance cache and `dist` fingerprint ignoring transitive JS imports                            | CONFIRMED, scope depends on runner | A08/A09 |
| P1             | Synchronizing ruleset content does not relint its consumers                                                | CONFIRMED                          | A10     |
| P2             | Source URI lost; rule exception converted into diagnostics without degraded status                         | CONFIRMED mechanism                | A11/A12 |
| Conditional P1 | External resources, deployed versions and impure functions remain to be distinguished                      | UNVERIFIED / SUSPECTED             | H01–H03 |

An identical application SHA is insufficient: establish the identity of the loaded executable, analyzed OpenAPI bytes and effective rules bundle.

## 2. Observed current architecture

### 2.1 Exact source-based flow

```text
Angular: YAML session changes
 → 600 ms debounce, comparison with latest persisted YAML
 → local concatMap queue
 → PUT /projects/:projectId/spec
NestJS: SaveProjectSpecUseCase.execute
 → YAML validation
 → contract written to local filesystem
 → PostgreSQL metadata synchronization
 → ProjectLintAdapter.markPending
 → ProjectLintSchedulerService.schedule
Scheduler: 1,500 ms debounce
 → pending per project; maximum 2 active analyses
 → exclude projects already running in this instance
 → RunProjectLintUseCase.execute
 → active catalogue selection / platform default / environment fallback
 → SpectralRunnerAdapter.lintFile
Worker: new worker_threads.Worker per call in sources
 → read OpenAPI file
 → bundleAndLoadRuleset then Spectral.run(content)
 → map diagnostics
 → inline message or temporary file above 2,000 diagnostics
NestJS: Studio filter
 → PostgreSQL project_lint_state upsert
Angular: GET /projects/:projectId/lint polling
 → stop once lintedAt is populated
 → display and badge
```

These thresholds are code constants, not measurements. The frontend queue does not coordinate multiple users. The scheduler serializes a project locally but does not prevent publication of an analysis that has become obsolete.

### 2.2 Save, selection and execution

`createProjectSpecPersistHost` deduplicates content and refreshes panel/badge after saving. `SaveProjectSpecUseCase.execute` writes YAML before metadata, pending state and scheduling: no shared transaction across filesystem, PostgreSQL and scheduler memory.

Creation/import and `activeRulesetId` changes also trigger analysis. `UpdateProjectUseCase.execute` schedules lint when that selection changes; synchronizing content under the same ruleset does not take this branch.

`RunProjectLintUseCase` checks contract existence, constructs an absolute path and resolves the active catalogue row or platform default. If no row is found, it uses the environment default. The job carries no snapshot, revision or rules version.

`SpectralRunnerAdapter.lintFile` passes `attachPositions: false`, then filters results. This avoids additional enrichment by `attachYamlPositions` without necessarily removing already mapped Spectral positions. `lintContent` enriches by default; above 256,000 characters and without enrichment, it uses a temporary file.

### 2.3 Publication and frontend

The upsert replaces the latest result by `projectId` without a freshness condition. `markPending` stores an epoch timestamp, empty diagnostics and null ruleset; the HTTP mapper converts that timestamp to `lintedAt: null`. GET reads the PostgreSQL cache without recomputation.

Studio hides generic `info`/`hint` diagnostics while retaining those prefixed `apiora-`. Policy applies at runner output and database reads. The panel deliberately retains old diagnostics while pending. Its polling generation protects against old frontend loops, not stale backend results. Polling stops on a populated timestamp and allows roughly three minutes of waiting.

### 2.4 Local compiled variant: essential distinction

Package exports target `dist/index.js` and `dist/index.cjs`. Both local artifacts contain a custom `worker_threads` pool, persistent by default, with configurable size, queue, timeout and recycling. This is not Piscina. Each worker retains `Ruleset` instances by version key but creates a new `Spectral` per task.

This implementation does not exist in the corresponding current sources. Artifacts are not tracked by Git. The observed Dockerfile rebuilds the package: a complete build through that path should produce source behaviour. The executable in both environments remains UNVERIFIED.

## 3. Code map

| Path                                                                                                        | Class/function                                                                          | Lines                             | Role                                   |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------- |
| `apps/frontend/src/app/features/projects/utils/project-spec-persist.host.ts`                                | `createProjectSpecPersistHost`, `bindAutosave`                                          | 27–29, 68–115, 129–150            | Autosave and refresh                   |
| `apps/frontend/src/app/features/projects/utils/project-spec-save.queue.ts`                                  | `createSerialPersist`                                                                   | 9–46                              | Local PUT queue                        |
| `apps/frontend/src/app/features/projects/services/projects.service.ts`                                      | `saveSpec`, `getLint`                                                                   | 60–69                             | HTTP calls                             |
| `apps/backend/src/modules/project/api/controllers/project.controller.ts`                                    | `putSpec`                                                                               | 253–266                           | NestJS entry                           |
| `apps/backend/src/modules/project/domain/use-cases/save-project-spec.use-case.ts`                           | `SaveProjectSpecUseCase.execute`                                                        | 38–81                             | Validation, storage, pending, schedule |
| `apps/backend/src/modules/project/domain/use-cases/update-project.use-case.ts`                              | `UpdateProjectUseCase.execute`                                                          | 66–79                             | Title and rules selection              |
| `apps/backend/src/modules/project/domain/services/project-lint-scheduler.service.ts`                        | `schedule`, `pump`, `takeNextIdlePending`, `executeLint`                                | 8–61, 64–119                      | In-memory scheduling                   |
| `apps/backend/src/modules/project/domain/use-cases/run-project-lint.use-case.ts`                            | `execute`, `resolveRuleset`                                                             | 42–80, 83–110                     | Selection and publication              |
| `apps/backend/src/infrastructure/lint/spectral-runner.adapter.ts`                                           | `lintFile`, `lintContent`, `runLint`                                                    | 24–98                             | Engine adapter                         |
| `apps/backend/src/shared/ports/spectral-runner.port.ts`                                                     | `SpectralRunnerPort`                                                                    | 3–33                              | Execution port                         |
| `packages/oas-spectral/src/lint-openapi-off-thread.ts`                                                      | `runWorkerJob`, wrappers, `isWorkerUnavailable`                                         | 45–95, 100–135                    | One-off worker and fallback            |
| `packages/oas-spectral/src/lint-openapi-worker.ts`                                                          | `run`, `postDiagnostics`                                                                | 15–59                             | Worker protocol                        |
| `packages/oas-spectral/src/lint-openapi.ts`                                                                 | `getSpectral`, `lintOpenApiContent`, `lintOpenApiFile`, reset                           | 21–75                             | Cache and engine                       |
| `packages/oas-spectral/src/resolve-ruleset.ts`                                                              | `resolveFileRuleset`, `resolveRuleset`                                                  | 11–33                             | Bundling                               |
| `packages/oas-spectral/src/ruleset-ref-key.ts`                                                              | `rulesetRefKey`                                                                         | 3–9                               | Path-based key                         |
| `packages/oas-spectral/src/ensure-default-ruleset-cache.ts`                                                 | `isCacheValid`, `gitCloneRepo`, `writeOverlay`, `ensureDefaultRulesetCache`             | 69–134, 151–169, 177–239          | Git cache and overlay                  |
| `apps/backend/src/infrastructure/lint/ruleset-cache.service.ts`                                             | `RulesetCacheService.ensureReady`                                                       | 22–83                             | Cache initialization                   |
| `apps/backend/src/modules/ruleset/domain/services/seed-platform-default-ruleset.service.ts`                 | `refreshPresetBundle`, `bundleIsMissing`, `seedSingleFileOverride`, `writePresetBundle` | 121–233                           | Catalogue copies                       |
| `apps/backend/src/modules/ruleset/domain/helpers/import-ruleset-from-source.ts`                             | Entry resolution, import and replacement                                                | 45–71, 153–210, 315–369, 378–451  | Complete Git import                    |
| `packages/oas-spectral/src/git-clone-shallow.ts`                                                            | `gitCloneShallow`                                                                       | 82–112                            | Clone and SHA                          |
| `apps/backend/src/modules/ruleset/domain/helpers/ruleset-operation-lock.ts`                                 | `withRulesetOperationLock`                                                              | 1–33                              | Local lock                             |
| `apps/backend/src/modules/ruleset/domain/use-cases/sync-ruleset.use-case.ts`                                | `executeLocked`                                                                         | 33–83                             | Catalogue sync                         |
| `apps/backend/src/modules/project/spi/adapters/project-lint.adapter.ts`                                     | `markPending`, `upsert`                                                                 | 26–54                             | Diagnostics persistence                |
| `apps/backend/src/infrastructure/database/schemas/project-lint-state.schema.ts`                             | `projectLintStateTable`                                                                 | 5–15                              | Latest project state                   |
| `apps/backend/src/modules/project/spi/mappers/project-lint-domain.mapper.ts`                                | `toModel`                                                                               | 9–22                              | Filter and summary                     |
| `apps/backend/src/modules/project/domain/use-cases/get-project-lint.use-case.ts`                            | `execute`                                                                               | 21–41                             | Cache read                             |
| `apps/frontend/src/app/features/projects/components/project-linter-panel/project-linter-panel.component.ts` | Polling, result retention                                                               | 298–381                           | Display                                |
| `apps/backend/src/infrastructure/storage/local-fs-storage.adapter.ts`                                       | `writeText`, `readText`                                                                 | 20–28                             | Filesystem                             |
| `packages/oas-spectral/dist/index.js`                                                                       | Configuration, fingerprint, pool, wrappers                                              | 94–155, 196–288, 333–651, 772–856 | Local compiled variant                 |
| `packages/oas-spectral/dist/lint-openapi-worker.js`                                                         | `loadRuleset`, `runSpectral`, messages                                                  | 13–60, 92–165                     | Local pool cache                       |

## 4. Business BPCE rules analysis

### 4.1 Git, versions and selection

`packages/contracts/src/ruleset/platform-presets.ts:6–28` defines Business API, Universal and Main. Business is the default, targeting `main-businessapi-release-ruleset.yaml`.

Platform cache: clone `--depth 1 --branch <ref>`, default ref `main`, record resolved SHA. Validity compares URL/ref/entry and file existence without consulting remote HEAD. The catalogue helper also uses `--branch`: this mechanism does not directly guarantee arbitrary SHA support. Pinning by SHA requires appropriate resolution.

Backend cache is under `storageRoot/rulesets-cache`. The cache observed in the package is not necessarily the backend cache. Catalogue presets are created with `source: builtin` without clone Git metadata and protected from sync/update/delete (`assert-ruleset-mutable.ts:7–17`). Compare effective content, not just names or row metadata.

### 4.2 Observed graph and overlays

```text
apiora-default-ruleset.yaml
├── rulesets/main-businessapi-release-ruleset.yaml
│   ├── main-ruleset.yaml
│   │   ├── oas/info/datatypes/basepath/path
│   │   ├── http-method/http-status-code/parameter
│   │   └── model/model-response/security
│   ├── documentation-ruleset.yaml
│   ├── public-api-ruleset.yaml
│   └── extensions-ruleset.yaml
└── apiora-needs-ruleset.yaml
```

Under `packages/oas-spectral/.rulesets-cache/rulesets/`: `main-businessapi-release-ruleset.yaml:17–56`, `main-ruleset.yaml:17–43`, `documentation-ruleset.yaml:17–34`.

`main-businessapi-ruleset.yaml:17–19` adds Arazzo to release; it is not the current preset entry. Inheritance disables and re-enables rules, notably inherited `spectral:oas` with `off`, and base security rules disabled by Business. Compare the final graph and severities.

Overlays add Needs after the preset: `ensure-default-ruleset-cache.ts:122–134` and `seed-platform-default-ruleset.service.ts:221–233`.

### 4.3 JavaScript and dependencies

The catalogue accepts YAML, `.js`, `.mjs`, `.cjs` and copies the complete tree excluding `.git`, `node_modules`, `.DS_Store`. The platform cache copies only `rulesets/`: a dependency outside this tree would be absent.

Local security, model, documentation and OWASP modules use `.mjs`. `owasp-extended-ruleset.mjs:1` and `spectral-documentation-ruleset-extended.mjs:1` import vendored modules under `imported/`. Their unpkg provenance comments do not imply downloading on every lint.

The installed bundler supplies integrated Spectral modules through builtins and has CDN resolution for other package imports. Dependencies of the imported repository are not installed; its package.json does not guarantee hermetic resolution.

Evidence under `node_modules/.pnpm/@stoplight+spectral-ruleset-bundler@1.7.0/node_modules/@stoplight/spectral-ruleset-bundler/dist/`: `presets/runtime.js:8`, `plugins/builtins.js:12–40`, `plugins/skypack.js:8–20`, `plugins/url.js:7–35`.

### 4.4 Cache and version anomalies

#### A01 — Divergent sources and executable artifacts

- **Priority: P1. Status: CONFIRMED locally; incident involvement UNVERIFIED.**
- **Files/lines:** `packages/oas-spectral/package.json:9–16`; `src/lint-openapi-off-thread.ts:47–95`; `dist/index.cjs:318–319`; `dist/index.js:94–138, 333–651`; `dist/lint-openapi-worker.js:13–60`.
- **Mechanism:** exports target dist containing a pool/protocol absent from sources; artifacts untracked by Git.
- **Consequences:** same checkout, different behaviour depending on rebuild; potentially inconsistent partial distribution.
- **Correction:** clean, traceable build, consistent package, CI reconstruction check.
- **Test:** rebuild an isolated copy; compare exports, protocols and checksums with files actually resolved in deployments.

#### A02 — Git branch frozen in a cache without remote refresh

- **Priority: P1. Status: CONFIRMED.**
- **Files/lines:** `packages/oas-spectral/src/ensure-default-ruleset-cache.ts:69–98, 192–209`; `apps/backend/src/infrastructure/config/validate-env.ts:37`.
- **Mechanism:** identical URL/ref/entry and present files suffice; no expiry or remote check.
- **Consequences:** caches initialized at different times tied to different commits under `main`.
- **Correction:** explicitly promoted immutable version, provenance and actual SHA support.
- **Test:** initialize two caches before/after a branch change, call ensure again without force, compare SHA/content.

#### A03 — Catalogue copies frozen independently of cache

- **Priority: P1. Status: CONFIRMED.**
- **Files/lines:** `apps/backend/src/modules/ruleset/domain/services/seed-platform-default-ruleset.service.ts:121–175, 177–201, 204–233`.
- **Mechanism:** refresh only when one of three files is missing; no hash. Single-file override copied only at creation.
- **Consequences:** fresh cache but old executed ruleset; old Needs; override change ignored by existing catalogue.
- **Correction:** versioned bundles and explicit migration/promotion; standalone override or complete copied graph.
- **Test:** change rule and Needs while retaining paths; restart, compare catalogue/cache hashes and diagnostics.

#### A08 — Spectral cache keyed by path

- **Priority: P1 in persistent processes, P2 for one-off workers. Status: CONFIRMED.**
- **Files/lines:** `packages/oas-spectral/src/lint-openapi.ts:21–33, 74–75`; `src/ruleset-ref-key.ts:3–9`; `src/ensure-default-ruleset-cache.ts:151–169, 217–239`.
- **Mechanism:** reused instance without content version; reset local to JS context, not across workers. Two initial calls may load independently without a single-flight promise.
- **Consequences:** old rules in memory; redundant loads; reused resolver/functions. One-off workers limit cache lifetime.
- **Correction:** bounded Ruleset cache by immutable version, single-flight; initially isolate Spectral per task.
- **Test:** analyze, change the file at the same path, analyze again without reset; compare cold/warm and concurrent calls.

#### A09 — Incomplete fingerprint in the local compiled pool

- **Priority: P1 if this dist is used. Status: CONFIRMED in dist only.**
- **Files/lines:** `packages/oas-spectral/dist/index.js:196–258, 266–288`; `dist/lint-openapi-worker.js:24–33`.
- **Mechanism:** traverses YAML extends but stops at JS files; transitive imports ignored. YAML functions traversed only with explicit functionsDir. URLs represented by tokens, not content. Absolute paths included in digest.
- **Consequences:** modified JS import without new key; different digests under two roots; fingerprinting does not freeze files loaded later.
- **Correction:** hermetic immutable bundle, complete portable fingerprint, identified dependencies/engine.
- **Test:** change only `imported/owasp-ruleset.mjs`, then an implicit functions-directory function; check key/result. Relocate an identical bundle to test target portability.

## 5. Differences between environments

### 5.1 Established facts and missing evidence

A01–A03 can cause lasting differences with identical application code; A04 may compare different revisions; A08/A09 depend on the runner; A10 retains results from an old rules version. None of these findings alone establishes the incident cause.

Record for each environment: image digest, loaded executable checksums, Node/Spectral/bundler, worker mode, lockfile hash; project and activeRulesetId, platform default and storageKey; complete effective catalogue hash with overlay/Needs; Git manifest separately; hash of read OpenAPI bytes and save/start/end/publication traces; diagnostics before/after filtering.

Do not export complete configuration or environment variables. An identical manifest does not prove identical files. `apps/backend/Dockerfile:3, 22–24, 34–39` pins Node and installs with frozen-lockfile; this reduces the variable-version hypothesis for that build path. The local lockfile pins core 1.23.0, bundler 1.7.0, rulesets 1.22.2 (`pnpm-lock.yaml:627–633`). Use of that path in deployments is not established.

### 5.2 Hypotheses

#### H01 — Variable external resources

- **Priority: conditional P1. Status: UNVERIFIED.**
- **Files/lines:** `packages/oas-spectral/src/resolve-ruleset.ts:22–25`; installed dependency `@stoplight/spectral-core/dist/spectral.js:19–39`; plugins in section 4.3.
- **Potential mechanism:** HTTP extends/imports or network-dependent `$ref`, remote content and resolver.
- **Consequences:** variable diagnostics, errors or timeout.
- **Correction:** materialize/version dependencies, explicit resolution policy.
- **Test/evidence:** inventory actually requested URIs, replay frozen then unavailable resources. No effective use by the incident contract established.

#### H02 — Mutable business state in custom functions

- **Priority: conditional P1. Status: SUSPECTED; BPCE contamination not demonstrated.**
- **Files/lines:** `packages/oas-spectral/.rulesets-cache/rulesets/model-integrity-ruleset.mjs:23–88`, `security-custom-ruleset.mjs:29–140`; `packages/oas-spectral/src/lint-openapi.ts:21–44`.
- **Potential mechanism:** reused closure/module or document mutation. Examined lists are local; module enums prove no defect.
- **Consequences:** dependence on the previous contract/worker.
- **Correction:** purity contracts and isolation; no rewrite without reproduction.
- **Test:** A→A, A→B→A, permutations, multiple workers and frozen input in a harness; compare canonical sets.

#### H03 — Different runtime versions or configuration

- **Priority: conditional P1. Status: UNVERIFIED.**
- **Files/lines:** `packages/oas-spectral/package.json:29–35`; `apps/backend/Dockerfile:3, 22–39`; `packages/oas-spectral/dist/index.js:94–138`.
- **Potential mechanism:** different build, old dist, different override/preset/mode. Manifest version ranges do not prove divergence with a frozen lockfile.
- **Consequences:** different implementation or rules.
- **Correction:** minimal execution manifest without secrets.
- **Test/evidence:** compare effective values/images, replay identical snapshot/bundle.

### 5.3 Asynchronous ordering and filtering

Installed Spectral awaits rule promises (`node_modules/.pnpm/@stoplight+spectral-core@1.23.0/node_modules/@stoplight/spectral-core/dist/runner/runner.js:26–58`), then deduplicates/sorts (`dist/runner/utils/results.js:5–37`). Asynchrony alone does not demonstrate a set difference. Separate order, severity and content.

The Studio filter (`packages/oas-diagnostics/src/filter-studio-lint-diagnostics.ts:19–30`) explains expected differences from raw Spectral; apply the same policy in comparisons.

## 6. Concurrency and diagnostic consistency

#### A04 — Publication without revision checks and prematurely satisfied polling

- **Priority: P1. Status: CONFIRMED allowed race; actual occurrence UNVERIFIED.**
- **Files/lines:** `apps/backend/src/modules/project/domain/use-cases/run-project-lint.use-case.ts:60–80`; `apps/backend/src/modules/project/spi/adapters/project-lint.adapter.ts:26–54`; `apps/backend/src/infrastructure/database/schemas/project-lint-state.schema.ts:5–15`; Angular panel in section 3, lines 323–350.
- **Mechanism:** A reads v1; B saves v2/pending; A publishes unchecked. lintedAt is a completion timestamp and suffices to stop polling.
- **Consequences:** v1 presented for v2, old ruleset published after selection change; later result B potentially not reread.
- **Correction:** revision, bundle version and generation; atomic conditional publication; polling targets the requested pair and explicit status.
- **Test:** pause A after reading, save B, release A; reject A publication. Repeat with ruleset change and two replicas.

#### A05 — Mutable contract and non-transactional saving

- **Priority: P1. Status: CONFIRMED missing guarantees; partial read SUSPECTED.**
- **Files/lines:** `apps/backend/src/infrastructure/storage/local-fs-storage.adapter.ts:20–28`; `save-project-spec.use-case.ts:76–79` at the section 3 path; `packages/oas-spectral/src/lint-openapi.ts:66–71`.
- **Mechanism:** direct writeFile to a path read later; no snapshot. Storage, metadata, pending and enqueue are separate.
- **Consequences:** job analyzes another revision, possible read during write, file changed without a job after an intermediate error, overwrites across clients.
- **Correction:** immutable snapshot, optimistic save concurrency and outbox; atomic local replacement is useful but insufficient for freshness.
- **Test:** controlled read/write interleavings; error injection at every boundary; concurrent saves with expected revision.

#### A06 — Bundle replacement without reader coordination

- **Priority: conditional P1. Status: CONFIRMED absence of exclusion; mixing/corruption SUSPECTED.**
- **Files/lines:** `packages/oas-spectral/src/ensure-default-ruleset-cache.ts:212–236`; `apps/backend/src/modules/ruleset/domain/helpers/import-ruleset-from-source.ts:315–369`; `ruleset-operation-lock.ts:1–33` in the same directory; `apps/backend/src/infrastructure/lint/ruleset-cache.service.ts:30–71`.
- **Mechanism:** platform deletion/copy with fixed .sync-tmp; catalogue renamed before installation. Lock covers mutations in one process, not readers or cache single-flight.
- **Consequences:** temporarily missing file, dependencies from different versions, interfering synchronizations.
- **Correction:** validated immutable directory followed by reference promotion; retain versions in use.
- **Test:** pause loading during replacement, two simultaneous synchronizations; check one bundle hash per job.

#### A07 — Volatile queue and local exclusion

- **Priority: P1. Status: CONFIRMED.**
- **Files/lines:** `apps/backend/src/modules/project/domain/services/project-lint-scheduler.service.ts:15–24, 46–61, 69–119`.
- **Mechanism:** in-memory timers/Map/Set; pending cleared on shutdown; errors logged without durable recovery.
- **Consequences:** pending state without a job after crash, cross-replica duplicates, concurrent overwrites.
- **Correction:** PostgreSQL jobs, atomic claim/lease, bounded retries, deduplication and idempotent publication.
- **Test:** stop before execution, crash during lint, lease expiry, two consumers; check recovery and current result.

#### A10 — Synchronization without consumer relint

- **Priority: P1. Status: CONFIRMED.**
- **Files/lines:** `apps/backend/src/modules/ruleset/domain/use-cases/sync-ruleset.use-case.ts:33–83`, `update-ruleset.use-case.ts:86–166`; `apps/backend/src/modules/project/domain/use-cases/update-project.use-case.ts:74–79`.
- **Mechanism:** content/metadata changed under the same identity without scheduling projects; only a different selection triggers this project branch.
- **Consequences:** old diagnostics presented indefinitely without sufficient version identity.
- **Correction:** version promotion, logical invalidation and consumer relint according to policy.
- **Test:** change a rule through sync without saving the spec; check new job and published version.

#### A11 — Lost document URI

- **Priority: P2. Status: CONFIRMED loss; impact SUSPECTED.**
- **Files/lines:** `packages/oas-spectral/src/lint-openapi.ts:44, 66–71`; `packages/oas-spectral/.rulesets-cache/rulesets/main-businessapi-release-ruleset.yaml:61–88`.
- **Mechanism:** content read then passed without source URI; ruleset overrides target filename patterns.
- **Consequences:** relative `$ref`/overrides lack expected source context; possible difference from a CLI retaining source.
- **Correction:** Spectral document with explicit logical URI and resolver; defined S3 semantics.
- **Test:** neighbouring-file reference and filename override; compare plain string with a sourced document.

#### A12 — Exception treated as a completed result

- **Priority: P2. Status: CONFIRMED.**
- **Files/lines:** `packages/oas-spectral/src/lint-openapi.ts:41–57`, `src/map-spectral-runtime-errors.ts:29–81`; `apps/backend/src/modules/project/domain/use-cases/run-project-lint.use-case.ts:69–80`; local cache `security-custom-ruleset.mjs:15–25`.
- **Mechanism:** Spectral rejection converted into runtime diagnostics replacing the normal result; publication without degraded status. Some functions assume, notably, that flow.scopes exists.
- **Consequences:** reduced list treated as complete; rule failure hiding other diagnostics.
- **Correction:** distinct failed/degraded status, explicit engine cause and latest valid result; hardening after reproduction.
- **Test:** sync/async exceptions and incomplete OAuth flow; check status and absence of false success.

#### A13 — Overly broad in-process fallback detection in sources

- **Priority: P2. Status: CONFIRMED predicate; actual occurrence UNVERIFIED.**
- **Files/lines:** `packages/oas-spectral/src/lint-openapi-off-thread.ts:100–135`.
- **Mechanism:** any error containing Cannot find module or ERR_MODULE_NOT_FOUND can trigger fallback, beyond the missing worker described by the comment.
- **Consequences:** dependency error replayed on the main thread, different cache lifetime, possible API blocking. Local dist conditions this fallback differently.
- **Correction:** startup availability check, typed error and explicit policy.
- **Test:** missing worker, missing internal import, ruleset error; verify execution path.

A task must analyze one immutable input, one bundle and an identified engine. Completing computation does not make the result current. Neither local serialization nor frontend generation replaces server-side conditional publication.

## 7. Target architecture: apps/linter, Node.js, Piscina, PostgreSQL and S3

This section is a proposal, not an observed deployed configuration. No quantified sizing is asserted.

```text
Angular → NestJS
 → immutable S3 snapshot
 → PostgreSQL transaction: current revision + job/outbox
apps/linter Node.js
 → short claim with lease/generation
 → exact snapshot/bundle reads and hash checks
 → Piscina task, persistent worker
 → identified result and explicit status
 → conditional PostgreSQL publication
Angular → GET targeting revision/version/status
```

### 7.1 PostgreSQL and consistency

Job: project/workspace, specRevision, object/version/hash, rulesetVersion, engineVersion/filter policy, generation, lease and attempts. Proposed states: queued, running, succeeded, degraded, failed, superseded.

Atomic claims with `FOR UPDATE SKIP LOCKED` are an option; keep transactions short and outside Spectral computation. Plan expired leases, recovery, idempotency and backpressure. Publish only if revision/bundle/generation still match the current request; retain the latest valid result separately from the current job.

### 7.2 S3 and snapshots

The current runner reconstructs a local path after a StoragePort call: replacing only the adapter with S3 is insufficient. Revisit the job model and ports.

Immutable objects by content/revision, VersionId if versioning is enabled, and explicit application hash. Do not systematically equate ETag with SHA-256. Write the object, then commit reference and outbox in the database; handle the absence of a shared S3/PostgreSQL transaction with idempotent retries and orphan cleanup.

Complete immutable bundles, verified local cache/extraction and retention while tasks use them. No latest-key read for a versioned job. Define logical URI and resolver for refs/overrides. Exclude signed URLs, tokens and credentials from diagnostics/logs.

### 7.3 Persistent Piscina

Export a task function to replace the one-off workerData protocol. Piscina replaces neither the durable queue nor CAS. Start with one active CPU task per worker; size after representative measurements.

Bounded compiled-Ruleset cache by version, single-flight loading; initially a new Spectral instance per task. Closures retained in Ruleset still need purity tests. No asynchronous work may outlive task completion; deadline with real interruption and harmless late results.

Choose content or immutable local paths after measuring transfers. Temporary files for large results may be reused provided crash/timeout cleanup is handled. The pool found only in dist must not become an implicit maintained source.

### 7.4 Hexagonal reuse

| Element                   | Reusable                                        | Adaptation                                     |
| ------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| `@apiora/oas-diagnostics` | Mapping, severities, summary, positions, filter | Version policy and distinguish engine errors   |
| `resolveRuleset`          | Bundling/builtin                                | Hermetic resolution and identified bundle      |
| BPCE functions            | Business logic                                  | Purity, repetition, invalid inputs             |
| `SpectralRunnerPort`      | Engine boundary                                 | Immutable input, URI, status and versions      |
| `ProjectLintPort`         | Persistence boundary                            | CAS and job/result separation                  |
| `StoragePort`             | Abstraction                                     | Versioned object, remove local-path assumption |
| Scheduler                 | Coalescing/deduplication as principles          | Durable queue and coordination                 |
| Use cases                 | Selection and orchestration                     | Remove NestJS/concrete I/O from shared core    |

Ports facilitate extraction; NestJS decorators, Git/filesystem helpers in the domain and absolute paths remain couplings.

## 8. Prioritized action plan

### P0 — Establish reproducibility before correction/migration

| Action                                  | Benefit                            | Risk/precaution                | Validation                                         |
| --------------------------------------- | ---------------------------------- | ------------------------------ | -------------------------------------------------- |
| Identify loaded files/images/mode       | Distinguish A01/H03                | Do not expose full environment | Checksums, Node resolution and versions            |
| Capture effective snapshot/bundle       | Distinguish cache/selection/engine | Do not rely on manifest alone  | Catalogue tree hash and read bytes                 |
| Replay in a frozen isolated environment | Locate difference                  | Do not modify deployed volumes | Canonicalization before/after filtering, cold/warm |

Outcome: execution attributable to a specific executable, snapshot and bundle. Preserve evidence before clearing caches.

### P1 — Integrity and recovery

| Action                                         | Benefit                    | Risk                           | Validation                                          |
| ---------------------------------------------- | -------------------------- | ------------------------------ | --------------------------------------------------- |
| Revisions, snapshots, CAS (A04/A05)            | Guaranteed current results | API/DB migration               | v1/v2 barriers, concurrent saves, ruleset changes   |
| Immutable bundles/promotions (A02/A03/A06/A09) | Reproducibility/rollback   | Missing dependencies/retention | JS imports, complete hash, readers during promotion |
| Jobs/outbox/leases/retries (A07)               | Crash recovery             | Duplicates/expiry              | Kill/restart, concurrent claims, idempotency        |
| Consumer relint (A10)                          | Rule consistency           | Queue spike                    | Promotion with backpressure/supersession            |
| Bounded versioned cache (A08/A09)              | Controlled reuse           | Closures/memory                | A→B→A, multiple workers, changed transitive import  |

### P2 — Robustness and extraction

| Action                         | Benefit                        | Risk                       | Validation                                        |
| ------------------------------ | ------------------------------ | -------------------------- | ------------------------------------------------- |
| Explicit URI/resolver          | Consistent refs/overrides      | Changed existing semantics | Relative fixtures, patterns, S3                   |
| Engine statuses/typed fallback | Visible failures               | Frontend compatibility     | Exceptions, missing dependency, timeout           |
| apps/linter and S3/Piscina     | API decoupled from computation | Complex delivery/recovery  | Parity, S3/DB errors, shutdown                    |
| Secret-free observability      | Reproducible investigation     | Cardinality/exposure       | Controlled job/revision/bundle/build/status       |
| Measurements before sizing     | Justified choices              | Biased corpus              | Representative contracts, cold/warm, queue/memory |

Existing scheduler tests cover local coalescing and serialization properties; they demonstrate neither revision-based publication nor distributed recovery. This audit claims no test result.

## Open questions for architecture review

1. Which executables and worker modes actually run in each environment? Are images fully rebuilt through the observed Dockerfile?
2. Should projects automatically follow new BPCE rules or retain an approved version? Who promotes versions?
3. Does Business mean the current release or the Arazzo variant? What parity is required with other BPCE tools?
4. What semantics apply to two concurrent saves: optimistic revision, merging or accepted overwriting?
5. Which `$ref` and network imports should be allowed, frozen and resolved from S3?
6. Does a rule exception invalidate the whole analysis or produce a degraded state? Which latest result should be displayed?
7. Which revision/status should be displayed after polling expires?
8. Which measurable volume, latency, memory and recovery objectives will determine Piscina sizing?
9. What retention is needed for snapshots, bundles, superseded results and orphan objects?
10. Does the linter write directly to business tables or through a dedicated protocol? What minimum permissions?
11. Which functions/dependencies are allowed in bundles, and what isolation level is required?
12. Which corpora and parallel comparison criteria must validate parity before switching?
