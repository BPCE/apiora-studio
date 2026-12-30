# Functional gate before P1

Baseline `745b8ae41662f5b7ab02965f0ed60758ecc78925` with evidence commit `9fd19cd`. Node 24.15.0, pnpm 11.24, Chromium 140.0.7339.186. Use the [audit prerequisites](angular-performance-audit.md) with loopback-only test services, local PostgreSQL and S3, disposable data and ports 3107, 4200 and 4216 free. Never supply production credentials.

Set `BUNDLES` to a trusted offline directory containing the original JSON bundles `bpce-business-api.json`, `bpce-universal.json` and `bpce-main.json`. These contain executable rules. The gate pins their manifest hashes and Spectral runtime 1.1.5 in [the runner](../../scripts/functional-regression.mjs). Missing fixtures fail the gate. Use a fresh worker to observe cold loads.

## Reproduce from the repository root

Run in Bash. Keep the environment alive for the additional browser suites below. Keep all tokens and traces outside Git.

```bash
set -eu
umask 077
A=$(mktemp -d)
export NG_CLI_ANALYTICS=false NG_BUILD_MAX_WORKERS=2
pnpm build
pnpm --filter @apiora/backend build
pnpm --filter @apiora/linter build
node apps/frontend/scripts/write-version.mjs
pnpm --filter @apiora/frontend exec ng build --configuration production --output-path "$A/prod"
for suite in lint typecheck test; do pnpm exec turbo run "$suite" --force --concurrency=3; done
(cd apps/backend && node_modules/.bin/jest --config ./test/jest-integration.json --runInBand)
(cd apps/backend && node_modules/.bin/jest --config ./test/jest-e2e.json --runInBand)
(cd apps/linter && node_modules/.bin/vitest run test/s3.integration.spec.ts)
GIT_ALLOW_PROTOCOL=file node scripts/modeling-review-environment.mjs start > "$A/start.json"
D=$(node -p "require('$A/start.json').directory")
trap 'node scripts/modeling-review-environment.mjs stop "$D"' EXIT
run() {
  local mode=$1
  shift
  node scripts/angular-performance-audit.mjs "$D/state.json" "$A/prod" "$mode" "$A/$mode.json" "$@"
}
result=0
run gate "${BUNDLES:?offline fixtures required}" || result=$?
run cycle 1000:2.0 3000:3.0.3 10000:3.1.0 20000:3.1.0
for mode in limits boundary business interactions; do run "$mode" gate 1000; done
```

Start `cd apps/frontend && node_modules/.bin/ng serve --host 127.0.0.1 --port 4200` in another terminal once the production runs finish. The isolated API allows port 4200. Wait for `SELECT count(*) FROM ruleset_promotions WHERE completed_at IS NULL` to return zero in the isolated database before each live suite. Each project import queues work and the live runners have bounded startup waits.

Set `BENCHMARK_SESSIONS` to a private JSON file mapping `small` and `large` to `{baseUrl, token, projectId}` from this isolated API. Choose two complete, current publications with different positive totals and resume both on Info. The recorded run used 1 and 4,508 diagnostics. Never commit this file. Skips do not count as passes.

```bash
export E2E_BASE_URL=http://127.0.0.1:4200 E2E_PORT=4200 E2E_SKIP_WEBSERVER=1 APIORA_REVIEW_STATE="$D/state.json"
export BENCHMARK_SESSIONS="${BENCHMARK_SESSIONS:?isolated volume sessions required}"
(cd apps/frontend && node_modules/.bin/playwright test --workers=1 --grep-invert 'diagnostics-volume.spec.ts|security-requirements.spec.ts' --output="$A/mocks")
(cd apps/frontend && node_modules/.bin/playwright test e2e/security-requirements.spec.ts e2e/diagnostics-volume.spec.ts --workers=1 --output="$A/real")
YAML_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/yaml-ast-final-review-live.mjs "$D/state.json"
MODELING_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/modeling-review-live.mjs "$D/state.json"
PATHS_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/paths-review-live.mjs "$D/state.json"
exit "$result"
```

## Decision matrix

Require all scenarios, zero page errors and blocked requests, and inspect the companion JSON measurements. Timing values alone are never acceptance criteria.

| Surface                 | Baseline evidence                                                                                                                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace and services  | 1,331 unit, 96 backend integration, 70 API E2E and 38 worker integration tests passed. Builds and typechecks passed. Four frontend lint warnings.                                                                                                                |
| Existing Chromium tests | 96 passed including 7 live security tests. Two volume skips passed separately with sessions. Other mocked tests are supplementary.                                                                                                                               |
| Live reviews            | 26 Modeling and 9 Paths passed after sequential retries. YAML review verified Ace annotation, marker, cursor and HTTP 304 with zero new jobs.                                                                                                                    |
| Production cycles       | All four size/version pairs completed. At 20,000 lines export matched saved YAML, reopening succeeded and reimport returned 201. Limits accepted 499,999 and 500,000 characters and rejected 500,001. Check file admission and API rejection above 20,000 lines. |
| Lint                    | All six steps exercised with editor open and closed. Recursive pointer fallback passed. Business → Universal → Main → Business returned 20 → 12 → 9 → 20 diagnostics, current revision and engine, previous publication 409 and warm reuse.                      |
| Red on baseline         | Immediate Check after paste returned empty-spec. Replacement and edited YAML exports lost source formatting despite matching parsed values. Path rename retained the previous path. Pending save exposed stale positioning.                                      |

The new gate passed 14 of 19 scenarios, with zero browser exceptions or blocked requests. The stale click targeted line 11 instead of 12. The next publication matched the reopened source. Each historical bundle showed both cold and warm execution across the isolated runs.

## Corrected run at `a82d83adaeeccb38f67c82adbce4ec9b7179ebdd`

**19/19 passed** on a fresh isolated stack. All six production runner modes recorded zero page exceptions and zero blocked requests. Each historical bundle was cold on first selection and Business API was warm on reselection. All four size/version pairs, 13 limit measurements and 20,000-line exact export/reimport passed.

| Original failure              | Cause and verified change                                                                                                                                                                                                                                            |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Replacement and edited source | Rebuilding Studio snapshots and dumping the merged public document discarded source details. Serializing only private fields preserves exact export after reload in both cases.                                                                                      |
| Path rename                   | The last-row locator could change targets during rendering. The form also rebuilt new keys as stub operations. Bind to the added row and rename the existing Path Item by source range. Verify the complete tree, a refused collision, persistence and exact export. |
| Diagnostic navigation         | A pending edit retained the previous coordinates. Resolve the pointer against the displayed draft and restore precise coordinates on publication. Trailing comments must not move private fields ahead of the public mapping.                                        |
| Immediate Check               | The page read the previous value during Ace’s debounce window. Flush the pending change synchronously before checking.                                                                                                                                               |

Workspace tests 1,341, backend integration 96, API E2E 70, worker integration 38. Builds, typechecks and lint passed with four existing frontend lint warnings. Playwright passed 89 supplementary tests on port 4215 and all 9 live tests on port 4200. Live Modeling passed 26/26, Paths 9/9 and YAML 1/1 including 304 reuse with zero new jobs.

The first live Security attempt used port 4215, which lacked the API CORS response header. The first YAML review timed out before assertions while project promotions took up to 74 seconds. Confirmed zero pending promotions before rerunning. No timeout or assertion was relaxed. This evidence covers the requested base and local stack only. Recheck CI against current main before merge.

## P1 local verification — 18 December 2026

Run `node --test scripts/angular-cycle-checks.spec.mjs` before the campaign. All 12 runner tests passed. A duplicate import returned 409 and the runner exited nonzero. Use fresh environments for repeated cycles. A successful process must cover every requested case, including explicit 400 rejections over the limit. The gate requires 20 distinct passing scenarios.

On the working tree above `28b17b2`, all 20 real scenarios passed, including six-step navigation, pending saves, path references and all three pinned historical bundles. The 20,000-line export matched storage and reimported with 201. All 13 admission probes matched the existing limits. No page errors or blocked requests were recorded by the audit modes. Unit tests 1,354, backend integration 96, E2E 70, worker 38, Playwright 89 mocked and 9 live, Modeling 26, Paths 9 and YAML 1 passed. The YAML review observed 304 reuse with zero new jobs. See the [paired results and profiling limitation](angular-performance-audit.md#p1-projection-reuse--18-december-2026).

## P1.2 local verification — 18 December 2026

On the working tree above `e9a50e7`, all 20 real scenarios passed, including six-step diagnostic navigation and three historical bundles (20/12/9/20 diagnostics). All four contract cycles and 13 admission probes matched expectations. The 20,000-line export matched storage and reimported with 201. No blocked requests or page errors were recorded in the production audit modes. YAML confirmed 304 reuse with no new job.

Passed 12 runner tests, 1,358 monorepo unit tests, 96 backend integration, 70 backend E2E, 38 worker integration, 26 Modeling, 9 Paths and 1 YAML live checks. Four component tests cover render counts, rapid updates, scroll restoration, project replacement and teardown. Seven new browser cases cover the six steps, tab switching, theme, expansion, parameter and security display, invalid YAML recovery, regrouping and operation changes.

Playwright ran serially. The first mocked run passed 94/96. Two sync tests matched both the active Swagger tree and the temporary overlay. The shared selector now waits for the overlay to clear and targets the active host with the original content assertions. The full mocked run then passed 96/96 with retries disabled. The separate real-service group passed 9/9. See [production measurements and retention limits](angular-performance-audit.md#p12-swagger-preview--18-december-2026).

## Angular bundle validation — 18 December 2026

Working tree above `520d759`. Follow the campaign above with `pnpm install --frozen-lockfile`, forced Turbo tasks, production `--stats-json` and Playwright `--retries=0`. The freshly rebuilt Angular browser output matched the benchmark candidate byte for byte. Run `node --test scripts/angular-cycle-checks.spec.mjs`, `pnpm --filter @apiora/docs build` and frontend `tsc --noEmit` for app, spec and e2e as well.

- 12 runner tests, 1,358 unit tests, 96 backend integration, 70 backend E2E and 38 worker tests passed. Builds, lint and typechecks passed with four existing accessibility warnings. Default Prettier flags 31 contracts files on both revisions. Only the Zod import changed in those files.
- 20 distinct production scenarios passed, including diagnostic navigation on six steps and all three historical bundles (20/12/9/20 diagnostics). All 13 admission probes matched the limits. All four cycles saved once and produced one edit job and one run. The 20k export matched storage and exact readback in a different project after HTTP 201.
- 105 distinct Playwright results matched the inventory (96 simulated, 9 real, including volumes of 1 and 4,508 diagnostics). No mandatory skips. Modeling 26/26 including concurrent writes, Paths 9/9 and YAML 1/1 passed. Ace cursor, annotation and marker matched the saved source. HTTP 304 created no additional job. The separate `memory` run with `sw 10000 tabs` completed all 12 project cycles across four projects.
- A temporary browser event observer exposed test setup issues that page-only assertions missed. The audit and live scripts and auth fixture now avoid storage access on the initial blank document. Standalone export tests supply the missing workspace endpoints and the Modeling benchmark leaves the project before removing routes. Reran the gate, live reviews and complete simulated suite without weakening content assertions. The final simulated suite showed no request failures or page exceptions. The intentional lost-acknowledgement failure in Modeling verifies recovery. No unexpected external destination or blocked request was observed.

See the [bundle and browser measurements](angular-performance-audit.md#angular-bundle-optimization--18-december-2026).

## Import atomicity and promotion recovery

On migrated main `035ecd6`, POST the following text twice to `/v1/projects/import`
in one fresh workspace with an active ruleset. Pass different explicit request
titles `A` and `B` and keep the YAML unchanged.

```yaml
openapi: 3.1.0
info: { title: Probe, version: "1" }
paths: {}
```

The title precheck accepted both slugs. Project creation and its targeted promotion
committed before upload. The revision transaction then applied the document title.
The second update hit `projects_workspace_identity_unique`. HTTP 201 then 409 left
one revision-zero project. Its promotion repeatedly read an absent legacy key.
With the fix the same responses leave only the original project at revision one.
Concurrent duplicates also produce one winner. Run migrations in tests, since
schema push alone missed the expression index from migration 0008.

| Interruption                                                                                      | Durable outcome                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before upload or during conditional PUT and verification                                          | No project. A lost response can leave immutable bytes.                                                                                                                            |
| After verification, before commit, including a conflicting insert, metadata update or job failure | No partial rows. Project, targeted promotion, revision, metadata and lint request share the catalogue-locked transaction.                                                         |
| Lost commit acknowledgement or response                                                           | Check workspace and document identity before retrying creation. Reuse the save ID and precondition for an uncertain existing-project write. Never compensate by deleting objects. |
| After commit, before claim or publication                                                         | Durable requests retain the existing worker leases, revision and generation fences.                                                                                               |
| Legacy migration interrupted before checkpoint                                                    | Recheck the revision and replay the deterministic promotion request. The cursor and targeted deferral commit together under the lease.                                            |

Apply migration 0018 before deploying the new backend. For a read-only inventory
after migration, bind the workspace ID and review the following candidates.

```sql
SELECT p.id, p.spec_revision, t.id AS promotion, t.completed_at,
       t.read_failure, t.read_failures
FROM projects p
LEFT JOIN ruleset_promotions t ON t.target_project_id = p.id
WHERE p.workspace_id = $1 AND p.spec_revision = 0
  AND NOT EXISTS (SELECT 1 FROM project_spec_revisions r WHERE r.project_id = p.id)
```

Valid legacy projects can also match. Check the configured prefix and
`w/<workspace>/projects/<project>/spec.yaml` against backups and ownership.
An object 404 requires a successful bucket probe. Other read errors are
unavailability. Only fenced read failures count. Stop after three failures when
the latest probe confirms absence, five otherwise. A completed promotion with a
failure marker needs review. Fix storage access or restore verified bytes under
change control and schedule a fresh promotion. For absent content, require an
owner-approved replacement at the confirmed revision. Never infer ownership from
a slug, reset a lease, modify historical revisions or delete objects. Check
the new publication against the requested revision and effective ruleset.

The isolated import suite exercised sequential and simultaneous conflicts,
cross-workspace isolation, a real S3 upload refusal (403), interruption after
verified upload, rollback on job insertion, retry after restoring a legacy
object, inaccessible buckets and exhausted attempts across service restarts.
The worker suite includes process termination, lease recovery, timeout,
memory failure, storage backoff and publication fencing.

**GO for the atomicity fix alone.** Its independent run on `035ecd6` passed
1,358 unit and 86 script tests, 102 backend integration tests, 72 HTTP E2E,
38 worker integration tests and 105 Playwright scenarios (96 mocked and
9 real-service). The 20 functional scenarios, all three verified historical
bundles, production reviews, 26 Modeling and 9 Paths cases and live YAML
passed. Cache reuse returned 304 without new jobs. The exact 20,000-line
round trip advanced one revision and reimported into another workspace.
Production builds and typechecks passed. Lint retained four existing warnings.
No mandatory cases were skipped. No deployment inventory or repair was performed.

### Promotion recovery rollout (0018)

Apply 0018 before starting new replicas. Schedule a short, low-contention window
for PostgreSQL's ACCESS EXCLUSIVE table lock and monitor long-running transactions.
Existing promotions and old column-list inserts receive zero read failures and a
null failure reason. Old lease updates leave both fields intact. Drain old import
handlers and promotion consumers during rollout. Until retired, old instances
can still create incomplete imports or retry indefinitely.

The PostgreSQL 16 migration test upgrades leased and completed rows from 0017,
exercises old SQL after upgrade and injects a failure after both ALTER statements.
Drizzle rolls back the DDL with its migration transaction. Check locks and
migration history before retrying. For application rollback leave both columns
in place and suspend affected processing until the fix returns. Do not drop
columns, reset counters, replay completed promotions or delete historical data.

## P2.1 — Asset loading

Verified on 22 December 2026 against `6228fe85ce27886a4f74552a9847f2c9af27e9ab` plus the two PNG replacements identified in the [asset audit](angular-performance-audit.md#p21--production-assets-and-swagger-css). The browser output differed from the baseline only at `img/logo.png` and `img/favicon.png`. Swagger CSS stayed global. The rejected component stylesheet experiment was removed before the gate.

| Suite                                     | Passed |
| ----------------------------------------- | -----: |
| Monorepo unit tests                       |  1,374 |
| Node script tests                         |     86 |
| Backend integration (PostgreSQL and S3)   |    103 |
| NestJS HTTP E2E                           |     76 |
| Piscina and S3 integration                |     38 |
| Playwright, mocked API                    |    100 |
| Playwright, real diagnostics and security |      9 |
| Functional browser gate                   |     20 |
| Modeling live                             |     26 |
| Paths live                                |      9 |

The Playwright inventory listed 109 tests in 18 files. Both partitions ran with one worker and zero retries. The 20 scenarios include all three trusted historical Spectral bundles, verified against storage hashes and pinned manifests before execution. The live YAML suite returned HTTP 304 with zero new jobs. Concurrent saves, diagnostic navigation, import rollback, migration compatibility, promotion recovery and legacy oversized draft recovery passed. No mandatory skips. Turbo build, lint, typecheck and unit tasks ran with force and zero cache hits. Production builds and explicit backend, app, spec and E2E TypeScript checks passed. Four existing frontend accessibility warnings remain, alongside the existing Modeling style warning and dependency optimization warnings.

The optimized browser build completed four cycles, 13 limit probes, two business checks and 23 interaction checkpoints without blocked requests or page errors. The boundary fixture kept exactly 20,000 lines through import, save and export, advanced one revision and reimported with HTTP 201. The separate nine-case Unicode matrix used 19,999–20,001 lines and 499,999–500,001 UTF-16 units. Four combinations succeeded and five were refused without persistence changes after outstanding promotions settled. Independent HTTP 409 import and HTTP 400 save probes left the same revision, one project, one revision row, two promotions and three jobs. Title expansion rejection and a corrected retry passed.

All services used local disposable resources. The test campaign introduced no migration or production data change. Credentials, bundle contents, temporary sessions and browser traces stay outside Git.

## P2.2 editor interaction candidate

The original frontend delta over `b27df7171ae881fd40e0d8b26168e2a90eb455da` has SHA-256 `f5e70a6b5f06ce86d033809b3dc57bcbad4905eeb649130bfe7e14eef4d74dfb` using `git diff --binary HEAD -- apps packages scripts`. Reports are outside that fingerprint. All services and fixtures were local and disposable. The candidate adds one browser scenario for immediate removal of obsolete markers, rapid invalid-to-valid replacement and one recovered write.

| Campaign                                                  | Observed outcome                                                                                                                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Uncached monorepo and script tests                        | 1,374 and 86 passed                                                                                                                                                                   |
| PostgreSQL integration                                    | 103 passed, including promotion recovery, 0017 to 0018, DDL rollback and old SQL writers                                                                                              |
| Backend E2E, standard settings                            | **75 of 76 passed** on each of three complete invocations                                                                                                                             |
| Separate worker polling experiment                        | 76 of 76 passed at 500 ms                                                                                                                                                             |
| Piscina and object storage integration                    | 38 passed                                                                                                                                                                             |
| Playwright with zero retries and one worker per partition | 101 mocked and nine live passed, including visual, legacy recovery, conflict, preview and lifecycle scenarios                                                                         |
| Production functional runner                              | 20 passed including six-step diagnostic navigation, immediate standalone checks, pending saves and all three digest-verified historical bundles                                       |
| Additional production modes                               | Four cycles, 13 admission probes, one exact boundary round trip, two business and 23 interaction rows, zero page errors or blocked requests                                           |
| Live suites                                               | 26 Modeling, nine Paths and one YAML passed, including HTTP 304 with zero new jobs                                                                                                    |
| Independent negative controls                             | Nine line and UTF-16 combinations matched policy. Duplicate 409 and invalid 400 preserved project, revision, promotion and job counts. Title expansion rejection and recovery passed. |

The boundary run exercised import, form editing, save, export and reimport at 20,000 lines. Each contract cycle issued one PUT, one job and one execution. The code editor has a separate size constraint when private metadata expands the persisted representation. See the [interaction audit](./angular-performance-audit.md#p22-editor-interactions). Neither limit changed.

Production builds, typechecks and lint completed without errors. Four existing template accessibility warnings, a Modeling stylesheet budget warning and CommonJS warnings remain. No mandatory tests were skipped. No historical fixture was added to the repository.

**Initial gate — NO GO.** The default backend suite hit a PostgreSQL deadlock in `TestDatabaseManager.clean` at the pre-test truncate in `get-project-lint.e2e.spec.ts`. The first run failed before the policy test, the second before diagnostics after PUT, and the final serial run before cache invalidation. The suite starts a consumer before the suite and leaves it running between cases. Concurrent polling during cleanup is a plausible explanation. No database lock graph was collected. The 500 ms experiment changed only the consumer polling interval from its 50 ms default. It cannot certify the default gate. No production service or test assertion was changed.

**After test isolation — GO.** The consumer now starts after each database reset and teardown awaits its exit before the next reset. The full campaign above passed again with the same frontend and the default 50 ms interval. All 16 backend E2E suites passed on three consecutive runs (76/76 each, 228 executions). The first auxiliary environment startup overlapped dependency rebuilding and failed before serving requests. After the build completed, a fresh environment passed the conflict and boundary controls. The original measurements and the full local gate predate the dependency rebase. GitHub CI checks the rebased branch.

## P2.3 lifecycle regression

Baseline `bb97cecc737ea3d5cfe2e4f815a5c92a5b454eca` includes the editor interaction work. The candidate consists of two checks after asynchronous Ace loading and two Playwright cases in `ace-lifecycle.spec.ts`. SHA-256 of the three-line manifest from `shasum -a 256` on the standalone component, project component and test, in that order with repository-relative paths, is `d11334fd028850d4427cb6cc3ec3df64c3f5c3e4ff316d80579e4c816bea9112`. Profiling and regression production browser outputs compared byte-for-byte equal.

Both new cases reproduced late initialization of an obsolete mount on the baseline. Each holds the local Ace script, removes the original view, opens a replacement, releases the script and checks both the detached node and the active input. Both passed after the lifecycle guard. The test harness uses an explicit promise compatible with the project's TypeScript target.

| Area                        | Candidate results                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo and script tests   | 1,374 and 86 passed with task cache bypassed                                                                                                                                     |
| Backend integration and E2E | 103 and 76 passed with default consumer polling, including import atomicity, missing and transient storage, promotion recovery and migration 0018 compatibility                  |
| Worker integration          | 38 passed with Piscina and object storage                                                                                                                                        |
| Playwright                  | 112 tests discovered in 19 files. Final serial campaign passed 103 mocked and nine live with one worker and zero retries                                                         |
| Production runner           | 20 scenarios including six-step diagnostic navigation, immediate standalone checks, three digest-verified historical bundles and pending saves                                   |
| Additional modes            | Four cycles, 13 limit probes, one exact boundary round trip, two business and 23 interaction rows, zero page errors or blocked requests                                          |
| Independent controls        | All nine UTF-16 and line combinations matched policy. Rejected 400 and 409 operations preserved project, revision, promotion and job counts. Title expansion and recovery passed |
| Live suites                 | 26 Modeling, nine Paths and one YAML passed, including HTTP 304 with zero new jobs                                                                                               |

**Failure investigation.** The initial overlapping run passed 102 of 103 mocked tests and all nine live tests. The 50,000-line legacy Modeling case timed out at the existing 15-second Swagger visibility assertion. Its snapshot contained all 9,999 models and the preview loading status before Code Editor activation. The unchanged benchmark passed alone in 42.5 seconds overall. The entire mocked partition then ran before the production and live suites. All passed with the original timeouts and assertions. Concurrent load is a possible contributor. A precise cause was not established. Treat this as a timing risk for highly parallel runs.

Production builds, typechecks, lint, changed-file formatting and diff checks passed. Existing accessibility, stylesheet budget and CommonJS warnings remain. No mandatory check was skipped. The [memory audit](./angular-performance-audit.md#p23-memory-and-lifecycle) separates the optional measurement experiments from the functional gate.

## Studio metadata admission boundary

Final baseline `63cfa487f3f57564562f6cb227fb0dbcc1006028` after the dependency updates in #347 and #348. The first run used `284f3406b469f6efc618a5fed3470220f48217b9`. Both baselines reproduced the missing PUT and both candidates passed on separate isolated environments. Local implementation fingerprint `6efd3925265b04ad098455597f499f8d4860a37fb12a218e7a851d133c6e8889`. Hash the concatenation of sorted changed and new source and test paths, each followed by a zero byte and its raw SHA-256 digest. Exclude documentation and generated files. No new commit was created. See the [admission analysis](large-contract-support-audit.md#complete-source-admission-after-a-public-editor-change).

Run the additional mode on the disposable environment after building the frontend. The baseline intentionally times out awaiting the missing PUT after a valid title edit.

```bash
node scripts/angular-performance-audit.mjs "$APIORA_REVIEW_STATE" apps/frontend/dist/frontend metadata "$A/metadata.json"
```

The original round-trip suite failed five new assertions before correction. Both Chromium cases now pass. An external 20,000-line YAML document remains byte-exact outside the typed character. A second project has 19,999 visible lines and a private line. Inserting a newline produces a real overflow. The full draft download matches the rejected text including its private block. The saved source, revision, ETag and counts of jobs, promotions and revisions remain unchanged. Reducing the source and editing again yields exactly one new revision and job. Public export excludes private data.

| Check | Result |
| --- | --- |
| Unit and script inventories | 1,450 unit including 675 frontend, plus 99 script and runner tests |
| Services | 103 backend integration, 76 backend E2E and 38 worker integration tests. No recurrence of the prior login failure |
| Browser | 103 Playwright scenarios plus nine real-service cases, one worker and zero retries |
| Production browser gate | 20 core, four cycles, 13 admission, one exact boundary, two business and 23 interactions. Three historical bundles verified before execution. Zero browser errors or blocked requests |
| Live | YAML 1, Modeling 26, Paths 9. Coordination, transport and hardening passed including expiry and recovery. Zero retained objects among 660 tracked |
| Builds and quality | 16 forced builds and 24 forced quality tasks. Explicit application, spec, browser and coordination typechecks passed. No dependency audit findings. Frontend lint reported four warnings. Standalone Prettier also flagged existing indentation and wrapping in Endpoints, Needs and Security. No broad style rewrite |
| Production comparison | Identical backend (330) and worker (8) executable hashes. 617 of 645 browser JS/CSS files match by path and digest. Initial Angular bundle 834.71 to 834.75 kB. Same 1,694 production dependency name/version pairs |

First run on Chromium 161.0.8219.4, production bundles, one external 19,950-line project per variant, equal-length distinct titles. Alternate build order each round. Open a fresh context, enter Modeling and Code Editor, insert one character into the title, measure through two animation frames, observe the PUT and await current publication. Six rounds per build. All six baseline saves contained 19,974 lines. All six candidate saves contained 19,950. Median key times were 28.3 and 26.8 ms respectively, maxima 29.7 and 29.4 ms. Median acknowledgement times including debounce were 1,046 and 1,008 ms. No blocking time in the key samples. The small sample cannot establish statistical equivalence or production capacity.

At the exact boundary the candidate recorded 34.0 and 29.9 ms to the frame measurement and 1,019 and 1,053 ms through the PUT for external and protected sources respectively. The baseline has no successful acknowledgement to compare there. The final disposable database had no incomplete promotions or projects without revisions. Services were stopped.


On the final baseline the same six alternating rounds again yielded 19,974 versus 19,950 persisted lines, zero key blocking time, key medians of 29.3 versus 28.3 ms and acknowledgement medians of 1,044.5 versus 1,006.0 ms. The candidate key maximum was higher (35.6 versus 29.7 ms). There is no consistent median regression or evidence of equivalent tail latency. At 20,000 lines the candidate measured 34.7 and 22.6 ms with PUT responses at 1,000 and 1,016 ms. All 63 existing production browser cases and both added cases passed. The two suites ran with no automatic retries. No HTTP 401 recurred. The second service teardown followed 256 successful jobs, 24 superseded jobs, zero pending promotions and zero orphan projects.

### Shared anchors at the metadata boundary

On the Info step, removing the public definition of an anchor referenced by a private custom extension produced two distinct failures. Main at `dd84c4c315244e8934a1fc322d35443d646592aa` saved the edited public contract with HTTP 200 but omitted the custom block. The initial P0 candidate at `7fe28b05a7b0fa315e99f29a853c07fb6ae35ed8` sent an unresolved private alias and received HTTP 500. The visible editor string was correct in both cases.

Public edits must retain the previous private value unless a Studio form explicitly supplies a new value. The corrected patch checks resolved private values on the already parsed source and candidate when aliases are possible. If resolution fails or changes the value, the semantic fallback materializes the original private payload. This may change private comments, spelling and alias identity. Merge sources are checked with merge processing both on and off. Double-quoted escaped keys require decoded ownership checks. For the reverse dependency, a public alias of a private definition, the existing projection retains the entire source to avoid a dangling public alias. This remains a limitation for a public-only export.

The metadata browser probe now also edits the anchor through Ace and checks both the exact request and the stored source. Unit coverage includes redefinition, renaming, interleaving, escaped keys and the complete line budget after materialization.

## Paths reorder and same-project navigation

The live Paths runner includes a navigation group. Pass `navigation` as its optional scenario selector to run that group alone. It uses disposable projects and real mouse drags. An unexpected dialog fails the case immediately. Only the two explicitly requested draft-loss prompts are dismissed. No manual fixture is distributed.

### Origin and state

The confirmation and oversized route guard arrived in #285 at `c2854950e5140102ee713301aef08117684f66f3`. The trigger is the combination of that guard with pre-existing locked-session hydration. Paths introduced its reorder route in #182 at `6e484f2d17076fd65d44a0507e55e5a1fe994265`. Reordering locks the source and enqueues a save. On main the Needs page passed a newly serialized form document to `bootstrapSessionAfterPageHydrate`. This replaced the full text while keeping the public YAML and the form origin. The guard compared that oversized entry to a different recomposed acknowledgement. There was no oversized Ace recovery draft.

A local large Petstore import contained 10,132 lines and 301,826 UTF-16 units. The first drag normalized the terminal newline to 301,827 units. Subsequent comparisons used the same project and size. The following trace is for the immediate return on main. Sizes are lines / UTF-16 units.

| Step | Session revision | Public | Full session | Recovery | Durable head | Lint |
|---|---:|---|---|---|---|---|
| Needs | 1 | 10,132 / 301,827 | 10,132 / 301,827 | none | 2 | published 2 |
| Paths | 2 | unchanged | unchanged | none | 2 | published 2 |
| Drop | 3 | reordered | 10,132 / 301,827 | none | 2, save scheduled | published 2 |
| Needs after one successful PUT | 4 | reordered | 21,525 / 646,986 | none | 3 | queued |
| Paths requested | 4 | unchanged | five synthesized blocks | none | 3 | confirmation |

Ace stayed closed. The actual saved YAML remained 10,132 lines. The session acknowledgement was 21,527 lines and 647,068 units. Waiting for publication at revision 4 also reproduced the confirmation. The revision ETag advanced with each accepted PUT. No lint callback or stale recovery flag was required. Both the first #352 commit and its anchor correction retained the actual source on hydration. The counter signal participates in view invalidation but was absent from the failing main build.

### Browser comparison

The main immediately before #352 and the current main were both `dd84c4c315244e8934a1fc322d35443d646592aa`. One local development-browser trial per timing and build. Each cell reports immediate / after-publication timing in ms. Acknowledgement starts at pointer interaction and includes scheduling. Navigation includes two 400 ms observation pauses plus API reads. Blocking is the sum above 50 ms for long tasks from the first Paths observation through Needs. These are exploratory observations, insufficient to establish statistical equivalence.

| Build | Drag | PUT response | Round trip | Blocking through Needs |
|---|---|---|---|---|
| Main | 470 / 471 | 714 / 1196 | blocked / blocked | 235 / 225 |
| #352 initial 7fe28b05 | 481 / 479 | 684 / 1204 | 1342 / 1218 | 115 / 99 |
| #352 67258d0d | 483 / 486 | 696 / 1228 | 1358 / 1202 | 117 / 100 |
| Boundary correction | 480 / 496 | 702 / 1211 | 1403 / 1213 | 117 / 112 |

### Distinct boundary failure

A 20,000-line generated fixture failed on main and on #352 before navigation. Whole-document YAML serialization moved an inline comment and inserted whitespace, producing 20,002 lines. That guard result was accurate. Only when normal serialization would make an admitted source oversized, the new fallback tries moving complete source rows using fresh AST offsets. It reparses the candidate and requires the same checked serialization as the original AST move. Unsupported layouts retain the existing safe behavior. Normal documents keep their existing mutation path. No admission ceiling changed.

The new cases cover small, 10,000, 19,999 and 20,000 lines and 500,000 UTF-16 units. They exercise optional Needs metadata, repeated drags, pending and completed saves, the six steps, Swagger projection order, form and Ace changes, revision ETags, current publication identity and one job and Spectral execution per move. The real oversized case retains a complete downloadable draft and checks the durable ETag and job count. Leaving even within the same project can unmount an editor whose live oversized text has not been applied to the session. Keep the explicit warning in that case, including reload protection.

### Paths follow-up after the form mutation fix

The dependent change now runs the navigation suite in Quality, alongside the
[structured contract tests](source-intent.md). Six navigation fixtures passed
locally against the API and worker. The 10,000-line journey repeats the complete
100-line interaction, including two moves, the Whos edit, public source editing,
publication and genuine oversize recovery. Padding isolates boundary behavior.
The separate 360-operation scenario and private acceptance runs exercise actual
schema and operation density. Synthetic navigation timings do not predict production latency.
