# Phase 6 — Piscina as the sole engine

Local validation on 5 November 2026. Branch `feat/linter-v2`. No commit, push or OpenShift deployment. Previous phases were already present in the repository: this report covers only this batch.

## Verified environment

- Existing Docker Compose inspected; `pnpm docker:db:up` started PostgreSQL and SeaweedFS 4.52 with persistent volumes.
- Local S3 endpoint available (`/healthz`: 200), `apiora-dev` bucket accessible. Real write/read through the existing AWS SDK helper, bytes and SHA-256 verified (`6f4f010562a6617df632e346ba7726c2d861086a7536a5eea80bf6f6ec7ca4da`), then deletion of the verification object only.
- Backend migrations applied **only to isolated Testcontainers databases**, through `0017`. The Compose database containing existing projects was neither migrated nor changed.
- Rules are existing Business BPCE fixtures and local imports, synchronized then promoted in the test catalogue. No Git/BPCE download, remote or production data. Demo projects are not presented as real business contracts.
- The phase 5 reference flow first ran on six fixtures: six identical comparisons, including positions. Phase 6 primary validation reruns those same six inputs without changing expectations.

## Actual changes

### Execution and publication

`apps/linter start --consume` now claims **primary** jobs for the exact configured engine. The same consumer, SQL operations and Piscina workers are reused; `--consume-shadow` remains an explicitly separate mode for tests and history. No second queue.

`finishPrimary` completes the job and publishes Studio diagnostics in a short transaction only for a `complete`, still-current analysis with a valid token and lease after lock waits. Revision, generation, effective bundle version, engine identity, protocol and policy are checked. Downloads and Spectral execution stay outside transactions. Published state is untouched for retries, failures, degraded or shadow results.

Raw/Studio results and quality remain in the job. A degraded analysis preserves the latest complete diagnostics. Leases, heartbeats, bounded backoff, capacity-based admission, SIGTERM shutdown and fencing remain common to both modes.

### NestJS and transition

Memory scheduler, Spectral runner and shadow producer providers are removed from the NestJS graph. Production scheduler and runner files are deleted. Historical versions needed by parity/regression tests are in `test/support/legacy`, excluded from the backend build: this is not an application rollback mechanism.

Creation, import, saving, selection changes, title changes and relints use durable snapshots/revisions/jobs. `APIORA_S3_PROJECT_IDS` activation is no longer used to choose the save flow. The filesystem is read only to convert old specifications, without executing Spectral there. An immutable bundle must be promoted before new requests.

`LintTransitionService` batches old still-current legacy primary requests: new generation for the configured engine, unfinished old job marked `superseded` and token removed. Historical publications and completed executions remain intact. Projects without a revision enter the existing durable fanout; an inaccessible file leaves a recoverable targeted intent without blocking others. Conditional promotion-lease renewal remains.

`APIORA_LINTER_ENGINE_ID` is explicit and shared through configuration, without NestJS importing the linter. Obtain it after building with the exact consumer Node runtime. The backend fails startup if it is missing; a consumer rejects an incompatible build. New producers have no fallback to `spectral-legacy-v1`.

### `/oas/check` is actually used

Verified consumers: Angular OpenAPI checker service and Bruno request. The route is retained for projectless documents as decided by the user.

- `POST /oas/check`: 202 and ticket; `GET /oas/check/:jobId`: progress/result, restricted to the owning workspace.
- Same `lint_jobs` table, immutable S3 snapshot and exact bundle version. No fake project.
- Optional UUID request identity in the API, always supplied by Angular: retry with the same identity/content returns the same ticket; reuse with different content rejected.
- Angular polls without holding an HTTP request for the computation; degraded results are not presented as complete. Business response mapping and problem count cap are retained.
- Additive migration `0017`: nullable project/revision/generation for this case only, workspace, snapshot reference, expiry, idempotency index and constraint distinguishing the two job forms. Existing jobs retain their values.
- Tickets expire after 24 h; GET returns 410, then 404 after purging. Cleanup bounded to 25 tracked objects/minute, excluding active leases, with S3 deletion before row deletion; S3 failure leaves the row for retry.

### Project reads and Angular

The API adds current-request `status` and `quality` while returning the latest published diagnostics. Angular polls a queued/running job even when an old lint timestamp exists and displays degraded/failed states without erasing history. GET spec also provides the revision-zero ETag needed to convert an old document on the next save.

## Files affected by this batch

- `packages/lint-persistence/src/{contracts.ts,lint-job.adapter.ts,schemas/lint-job.schema.ts}`: primary mode and standalone form, without duplicating queue operations.
- `packages/contracts/src/oas-check/{check-oas.request.ts,check-oas.response.ts}` and `project/project-lint.response.ts`: asynchronous ticket and project status.
- `apps/linter/src/{consumer.ts,main.ts,config.ts}`, `test/s3.integration.spec.ts`, `README.md`: primary consumption, configuration and tests.
- `apps/backend/drizzle/0017_standalone_lint_checks.sql`, `meta/0017_snapshot.json`, `meta/_journal.json`: additive migration generated by Drizzle, backend as sole owner.
- Backend `infrastructure/lint/{check-job.adapter.ts,lint-transition.service.ts,lint.module.ts}`, `infrastructure/storage/storage.module.ts`, configuration and associated port: injection and transition.
- Backend `infrastructure/database/{spec-revision.adapter.ts,ruleset-version.adapter.ts}`; `modules/project/spi/adapters/{project.adapter.ts,project-lint.adapter.ts}`: configured-engine production and status reads.
- Backend `modules/project`: revision/relint services, creation/import/save/update/read use cases, model, mapper and module adapted; corresponding tests and catalogue/spec-save/parity integrations.
- Backend `modules/oas-check`: `check-job.port.ts`, use case, summary helper, controller, DTO, module and tests; old synchronous response mapper deleted.
- Production sources `spectral-runner.adapter.ts`, `project-lint-scheduler.service.ts`, `run-project-lint.use-case.ts` deleted; historical test references moved under `test/support/legacy/`, including historical relint/save orchestration.
- Frontend: `core/oas-check/oas-check-api.service{,.spec}.ts`, lint panel HTML/TS, badge, status helper and new `project-lint-status.spec.ts`.
- Bruno: POST adapted, new `get-check.bru`. Backend example configuration, `INSTALL.md`, linter README and decision note in both architecture documents. No CI, BPCE rule, dependency or framework added in this batch.

## Actually executed commands and results

pnpm commands used `pnpm_config_verify_deps_before_run=false`, matching the local installation. Docker tests use isolated containers. Initial attempts exposing test/implementation defects were fixed and the affected suites rerun; only final results are listed below.

| Command                                                                  | Result                                                                                                         |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `pnpm docker:db:up`                                                      | PostgreSQL/SeaweedFS started; real bucket/SHA check described above                                            |
| `pnpm exec turbo run build typecheck test --filter=@apiora/linter`       | 7 successful tasks; 25 linter tests passed, including six BPCE references, thread reuse/isolation and timeouts |
| `pnpm --filter @apiora/linter test:integration`                          | 28 tests passed on PostgreSQL/SeaweedFS/Piscina                                                                |
| `pnpm --filter @apiora/backend test --runInBand`                         | 47 suites, 157 tests passed                                                                                    |
| `pnpm --filter @apiora/backend test:integration --runInBand`             | 5 suites, 69 tests passed                                                                                      |
| `pnpm --filter @apiora/backend build`                                    | Passed                                                                                                         |
| `pnpm --filter @apiora/backend exec tsc --noEmit -p tsconfig.build.json` | Passed                                                                                                         |
| `pnpm --filter @apiora/backend exec tsc --noEmit`                        | Failed: three pre-existing test errors, detailed below                                                         |
| `pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.app.json`  | Passed                                                                                                         |
| `pnpm --filter @apiora/frontend test --watch=false`                      | 81 suites, 412 tests passed                                                                                    |
| `pnpm --filter @apiora/frontend build`                                   | Passed outside sandbox with `NG_BUILD_MAX_WORKERS=2`; sandbox attempts interrupted by SIGABRT                  |
| Targeted ESLint on affected backend files, with formatting/import fixes  | Passed                                                                                                         |
| `git diff --check`                                                       | Passed                                                                                                         |

The three global typecheck errors are an unresolved `@jest/globals` import in `project-metadata-from-spec.spec.ts` and two fixtures missing mandatory `description` in `create-ruleset.use-case.spec.ts`. They remain outside scope. Production build excludes these tests and passes. Angular build succeeds with budget warnings (initial 1.06 MB versus 900 kB, modeling SCSS 23.53 kB versus 18 kB) and CommonJS dependency warnings; not fixed in this batch. Two sandbox attempts were interrupted by SIGABRT and are not counted as successes. The outside-sandbox rerun exited with code 0.

The HTTP test uses real save/read controllers, use cases and ports, PostgreSQL, S3 and the compiled Piscina CLI. Workspace authentication context is supplied by test middleware: ticket isolation is checked in DB/HTTP, but this does not claim to revalidate the complete JWT chain.

## Evidence and limits

- Six BPCE inputs analyzed by the primary daemon: raw/Studio diagnostics identical to reference, positions and duplicates retained. No business expectations changed.
- Shadow job remains queued under the primary consumer; shadow suites continue verifying that mode cannot publish.
- Old attempt rejected after lease expiry/recovery. A degraded result retains existing non-empty complete diagnostics.
- Old legacy job replaced only once, historical publication preserved and old callback rejected.
- Projectless check: HTTP 202, idempotency, other workspace rejected, no project created, complete result, project state unchanged, expiry and purge verified.
- Inaccessible filesystem conversion isolated, durable retry intent, recovery by a new service instance and a single primary job per converted project.
- No real business contract added: evidence concerns the authorized BPCE corpus, not production observation or load measurement.
- No new linter Compose image/service or OpenShift deployment in this phase: the compiled consumer starts separately; image delivery/sizing remains phase 7.
- No silent conversion of jobs for another Piscina build: only the old legacy identity is transitioned automatically. Future build updates require a coordinated decision for incompatible requests.
- S3/PG non-atomicity for one-off checks: a crash after upload and before insert may leave a `checks/` orphan, without an invalid job. Configure a dedicated prefix lifecycle rule longer than 24 h, e.g. two days, before durable use. This batch does not install it on SeaweedFS. No generic GC or project snapshot/bundle purge.
- Schemas/migrations remain in the backend process. No production option can reactivate a historical Spectral runner. `nest build` cleans its output directory first; absence of runner, scheduler, execution use case and `test/support/legacy` helpers in the distribution was verified; historical types/models may remain.
