# Phase 5 — first batch: legacy / Piscina comparison

Local validation on isolated PostgreSQL 16 and SeaweedFS 4.52, without user-facing v2 activation. No development data used. No dependency, migration, CI, BPCE rule or reference snapshot changes.

## Observed results

The `ruleset-catalogue` integration test uses the NestJS injection container, real save use cases, debounced legacy scheduler, S3/PG adapters, project-scoped shadow producer, compiled `apps/linter --consume` process and its `--compare` command. A project outside the allowlist receives no shadow job. Only the legacy scheduler publishes to `project_lint_state`; the report does not modify it.

| Executed corpus              | Identical | Different | Not comparable | Degraded/failed |
| ---------------------------- | --------: | --------: | -------------: | --------------: |
| Six Business BPCE references |         6 |         0 |              0 |               0 |

Cases: `valid`, `business`, `security`, `documentation`, `apiora-complete`, `apiora-incomplete`. Raw and Studio-filtered diagnostics match; available positions match in all six comparisons. No business difference observed and no reference regenerated. The six saves concern six successive revisions of one project and the same immutable BPCE bundle.

The historical check in the linter suite separately produces **one expected not-comparable comparison**: the old primary job succeeded but retains neither quality nor raw diagnostics. It is never declared identical to shadow. Synthetic scenarios for differences, incompatible revisions/bundles and degraded/failed analyses test the comparator; they are not corpus discrepancies.

## Added guarantees

- Compare jobs linked by `shadow_of_job_id`, never the latest displayed results. One consistent SQL read; no analysis or S3 I/O inside a transaction.
- Check project, revision, generation, snapshot SHA-256, bundle version/hash, protocol, Studio policy and expected engines. Status and quality are always exposed. A complete result requires `succeeded` and `complete` on both sides, with raw and Studio diagnostics present.
- New immutable legacy analyses carry quality through their existing worker. Protected publication checks actually used hashes, then retains raw/Studio/quality in existing job columns. No backfill or quality inference merely from diagnostics being present. Historical Spectral APIs still return their arrays.
- Multiset comparison of `(code, severity, path, message)`: retain duplicates and ignore order. Missing occurrences produce readable differences. Positions are compared separately within matching diagnostics; their counters and `unavailable`/`partial` states prevent false equality when context is missing.
- `APIORA_LINTER_SHADOW_PROJECT_IDS` is an explicit list, empty by default. It limits shadow production without enabling S3. Projects must already have immutable snapshots and bundles. The consumer retains its phase 4 guarantees.

## Executed commands and results

From the root; local prefix `pnpm_config_verify_deps_before_run=false` avoids store-verification-driven reinstallation.

- `pnpm exec turbo run build typecheck test --filter=@apiora/linter --filter=@apiora/lint-persistence --filter=@apiora/oas-diagnostics --filter=@apiora/oas-spectral`: 12 successful tasks; diagnostics **33 tests**, Spectral **62 tests**, linter **25 unit tests**. Includes 20 comparison cases and a degraded-quality regression in the legacy worker.
- `pnpm --filter @apiora/backend test:integration --runInBand --testPathPatterns=ruleset-catalogue`: **16 tests passed**, including the six-case NestJS/Piscina flow.
- `pnpm --filter @apiora/backend test:integration --runInBand`: **64 tests passed**, 5 suites.
- Final targeted check on final files: `pnpm --filter @apiora/backend test:integration --runInBand --testPathPatterns=ruleset-catalogue --testNamePattern='compares the six BPCE'`: **1 test passed, 15 outside selection**; six identical pairs confirmed.
- `pnpm --filter @apiora/linter test:integration`: **25 tests passed**, including rejection of incomplete historical results and existing shadow/lease/retry protections.
- `pnpm --filter @apiora/backend build` and `pnpm --filter @apiora/backend exec tsc --noEmit -p tsconfig.build.json`: passed.
- Targeted ESLint on changed backend files: passed after import sorting and formatting. `git diff --check`: passed.
- `pnpm --filter @apiora/backend exec tsc --noEmit`: still fails with **four pre-existing errors**: missing `@jest/globals` in `project-metadata-from-spec.spec.ts:1`, `undefined` mock in `import-project.use-case.spec.ts:168`, and missing `description` in `create-ruleset.use-case.spec.ts:142,162`. No out-of-scope fixes applied.

## Usage and limits

See `apps/linter/README.md`. After building, configure the same `APIORA_LINTER_SHADOW_ENGINE_ID` fingerprint for backend/linter, then cohort UUIDs in the backend. Run `pnpm --filter @apiora/linter start --consume`. Obtain the read-only report with `pnpm --filter @apiora/linter start --compare UUID1 UUID2`, with `DATABASE_URL` and candidate identity in the environment; reading the report does not require S3.

The report is bounded to the first 25 selected pairs: an empty selection or one without jobs demonstrates no parity, and a larger cohort requires suitable observation before a global conclusion. Incomplete historical results remain not comparable; a new save/analysis is needed to create an attributable pair. No historical data changes.

The legacy identifier remains the existing contract `spectral-legacy-v1`, not a build fingerprint; pairs come from the actually executed job and its immutable inputs, while v2 has its exact identity. Local comparison demonstrates parity for the six cases, not all catalogue specifications or arbitrary legacy builds. External document `$ref` remains an explicit v2 limit: a technical execution failure must not be interpreted as either a business difference or parity.

Before progressive activation: Git review, cohort and observation duration definition for real projects, review of all differences and not-comparable/degraded results. No production storage test, cluster load test, switch, v2 publication epoch or dashboard added. No v2 publication, commit or push.

## Files in this batch

New:

- `packages/oas-diagnostics/src/compare-lint-analyses.ts`
- `packages/oas-diagnostics/src/compare-lint-analyses.spec.ts`
- `docs/validation/linter-v2/phase-5.md`

Changed relative to the previous approved batch, independently of accumulated Git state:

- `packages/oas-diagnostics/src/index.ts`
- `packages/oas-spectral/src/index.ts`
- `packages/oas-spectral/src/lint-openapi.ts`
- `packages/oas-spectral/src/lint-openapi-worker.ts`
- `packages/oas-spectral/src/lint-openapi-off-thread.ts`
- `packages/oas-spectral/src/lint-openapi-off-thread.spec.ts`
- `packages/lint-persistence/src/lint-job.adapter.ts`
- `apps/backend/src/infrastructure/config/configuration.service.ts`
- `apps/backend/src/infrastructure/config/validate-env.ts`
- `apps/backend/src/infrastructure/lint/shadow-lint-producer.service.ts`
- `apps/backend/src/infrastructure/lint/spectral-runner.adapter.ts`
- `apps/backend/src/infrastructure/database/spec-revision.adapter.ts`
- `apps/backend/src/shared/ports/spectral-runner.port.ts`
- `apps/backend/src/modules/project/domain/ports/spec-revision.port.ts`
- `apps/backend/src/modules/project/domain/services/project-spec-revision.service.ts`
- `apps/backend/src/modules/project/domain/use-cases/run-project-lint.use-case.ts`
- `apps/backend/test/integration/ruleset-catalogue.integration.spec.ts`
- `apps/linter/src/main.ts`
- `apps/linter/test/s3.integration.spec.ts`
- `apps/linter/README.md`

## Fixes following first-batch review

Both defects were reproduced before correction: degraded legacy publication returning `true`, and a pair with different positions counted as `identical`.

- Completing a degraded legacy job retains status, quality, raw/Studio diagnostics and finish time, then returns `false` before any `project_lint_state` update. Requested generation/job remain visible; the latest complete publication is preserved. The real test executes a complete rule, then a throwing rule on a new revision; a third save prevents old generations from republishing.
- Global status includes positions: `different` whenever positions differ; `not-comparable` with `incomplete-positions` when diagnostics match but positions are unavailable/partial. Raw/Studio summaries and position counters remain separate. Two empty sets are identical without positions to supply. The PostgreSQL report test explicitly checks `identical: 0, different: 1` for identical diagnostics with shifted positions.

Validation of these fixes:

- `pnpm exec turbo run build typecheck test --filter=@apiora/oas-diagnostics --filter=@apiora/lint-persistence --filter=@apiora/linter`: **10 successful tasks**, **37 diagnostics tests** and **25 linter unit tests** passed.
- `pnpm --filter @apiora/backend test:integration --runInBand`: **66 tests passed**, 5 suites, including both PostgreSQL regressions and the six-reference BPCE flow, still identical.
- `pnpm --filter @apiora/backend exec tsc --noEmit -p tsconfig.build.json`, targeted ESLint on adapter/tests and `git diff --check`: passed. Global typecheck and standalone linter integrations were not rerun for these fixes; earlier results above remain dated to initial implementation.

Affected files: `spec-revision.adapter.ts`, `ruleset-catalogue.integration.spec.ts`, `compare-lint-analyses.ts`, `compare-lint-analyses.spec.ts`, `apps/linter/README.md` and this report. No pagination, migration, dependency, BPCE rule, CI change or user switch added. No commit or push.
