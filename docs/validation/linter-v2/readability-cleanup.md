# Readability cleanup — linter and catalogue work

Date: 10 November 2026. No benchmark executed. No commit, push or CI change.

## Scope and initial state

Inventory established by comparing the current tree with `369e405`, before recent
PostgreSQL foundations, snapshot, bundle, Piscina and sole-engine commits. Existing
local changes are included and preserved. Examined commits include `3ae09eb`,
`9032d5e`, `ff815a6`, `dacc10a` and `ad1bebe`. This boundary defines a technical scope;
it does not claim to attribute every line to an author.

183 existing TypeScript files inventoried and structurally examined; 106 cleaned,
77 unchanged. Already well-spaced schemas, contracts, re-exports and tests were not
changed unnecessarily. Two older files absent from the current tree were also
recorded: `apps/backend/src/modules/oas-check/api/mappers/responses/check-oas-response.mapper.ts`
and `packages/oas-spectral/vitest.ruleset-repo.ts`. They are not restored.

Existing JS/Python benchmark tools were consulted; only `scripts/k6/run-local.mts`
received spacing changes. No generator or load test ran.

| Module                    | Audited files | Cleaned |
| ------------------------- | ------------: | ------: |
| apps/backend              |           101 |      48 |
| apps/frontend             |            23 |      23 |
| apps/linter               |            14 |      13 |
| packages/contracts        |             7 |       5 |
| packages/lint-persistence |            16 |       3 |
| packages/lint-storage     |             2 |       1 |
| packages/oas-diagnostics  |             3 |       2 |
| packages/oas-spectral     |            16 |      10 |
| scripts/k6                |             1 |       1 |

## Historical conventions retained

References examined in Git at `369e405`:

- `apps/backend/src/modules/ruleset/domain/services/seed-platform-default-ruleset.service.ts`:
  properties, constructor, public operation then private helpers; blank lines between
  methods and logical steps.
- `apps/backend/src/modules/ruleset/domain/use-cases/list-rulesets.use-case.ts`
  (last historical change `0330ef4`): simple use case, port injection, constructor/
  operation spacing, no extra abstraction.
- `packages/oas-spectral/src/lint-openapi.ts`: separate functions, distinct
  preparation/execution/mapping steps, readable guards.
- `packages/oas-diagnostics/src/attach-positions.ts`: named helpers and early returns,
  separation of resolution steps.

Configurations `apps/backend/.prettierrc`, `apps/backend/eslint.config.mjs`,
`apps/frontend/.prettierrc` and `apps/frontend/eslint.config.js` are retained. Frontend
uses width 100; backend keeps its existing configuration. Packages without their
own configuration retain dominant quote style per file, with other Prettier defaults:
historical references already use both quote styles. No formatter or repository
setting added.

No `AGENTS.md`, agent instructions or specific Cursor rule was found in the repository;
no `AGENTS.md` was found in checked parent directories. A minimal root `AGENTS.md`
is added for future work.

## Changes made

- Separate properties, constructors, getters, methods and top-level declarations.
- Space guards, transactions, object reads, processing and returns; separate adjacent
  tests and hooks.
- Group consumer/pool properties by role.
- Order methods in `LintConsumer`, `Linter`, `CheckJobAdapter` and `RulesetVersionAdapter`
  so construction, exposed operations and private helpers are identifiable. No property
  initializer moved.
- Apply Prettier; no renaming, method extraction, executed-import or SQL query changes.

A temporary initial-state copy supported before/after TypeScript syntax-tree comparison
across all 183 files. Whitespace, presentation parentheses and equivalent quotes are
normalized; only method ordering in the four named classes is permitted. Result:
no statement, expression, type or initializer differences. This complements tests;
it is not a formal proof of every execution property. No extra tool added to the repository.

## Checks actually executed

pnpm commands used `pnpm_config_verify_deps_before_run=false`.

| Check / command                                                                                                                                                           | Result                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Backend-installed Prettier, `resolveConfig`, `format`, then `check` with each file path                                                                                   | 183/183 compliant                                            |
| Backend/frontend ESLint on cleaned files, then before/after `lintText` comparison                                                                                         | No new finding                                               |
| `pnpm -r --filter @apiora/contracts --filter @apiora/oas-diagnostics --filter @apiora/lint-storage --filter @apiora/lint-persistence --filter @apiora/oas-spectral build` | Passed                                                       |
| Same selection plus `--filter @apiora/linter`, command `typecheck`                                                                                                        | Passed                                                       |
| `pnpm --filter @apiora/linter build`                                                                                                                                      | Passed                                                       |
| `pnpm --filter @apiora/backend build`                                                                                                                                     | Passed                                                       |
| `pnpm --filter @apiora/angular-ui build`                                                                                                                                  | Passed; local prerequisite for Angular suite                 |
| `pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.app.json`                                                                                                   | Passed                                                       |
| `pnpm --filter @apiora/backend exec tsc --noEmit`                                                                                                                         | Failed: three pre-existing errors below                      |
| `pnpm --filter @apiora/backend test --runInBand`                                                                                                                          | 49 suites, 163 tests passed                                  |
| `pnpm --filter @apiora/backend test:integration --runInBand`                                                                                                              | 5 suites, 74 tests passed                                    |
| `pnpm --filter @apiora/linter test`                                                                                                                                       | 4 files, 28 tests passed                                     |
| `pnpm --filter @apiora/linter test:integration`                                                                                                                           | 1 file, 30 tests passed                                      |
| `pnpm --filter @apiora/oas-diagnostics test`                                                                                                                              | 4 files, 37 tests passed                                     |
| `pnpm --filter @apiora/oas-spectral test`                                                                                                                                 | 9 files, 62 tests passed, including Business BPCE references |
| `pnpm --filter @apiora/frontend test --watch=false`                                                                                                                       | 82 files, 431 tests passed                                   |
| `git diff --check`                                                                                                                                                        | Passed                                                       |

Benchmark runner was only typechecked, not executed:

`pnpm --filter @apiora/backend exec tsc --noEmit --strict --skipLibCheck --target es2022 --module NodeNext --moduleResolution NodeNext --typeRoots node_modules/@types --types node ../../scripts/k6/run-local.mts`: passed.

Integrations use isolated containers already provided by tests; no business environment
or development volume changed. Tests deliberately inject S3 failures, OOM and inaccessible
files; expected error logs are not suite failures.

### Explicit limits and failures

ESLint across 106 cleaned files: **two errors before, the same two after**, no warning
or new error. Packages and `apps/linter` have no dedicated ESLint configuration;
their check explicitly reuses the frontend's non-type-aware configuration. Since
that configuration does not cover `.mts`, `run-local.mts` content is analyzed through
`lintText` with virtual path `run-local.ts`; the real file stays `.mts`. This creates
no persistent configuration and does not replace its strict typecheck.

- `apps/linter/test/s3.integration.spec.ts`: `max-lines`, 1,025 counted lines excluding
  comments/blank lines, limit 800.
- `packages/oas-spectral/src/git-clone-shallow.ts`: `preserve-caught-error`, existing
  exception without `cause`. Adding the property would change the exposed error;
  not done in this cleanup.

Global backend typecheck:

- `src/modules/project/domain/helpers/__tests__/project-metadata-from-spec.spec.ts:1`:
  module `@jest/globals` not found.
- `src/modules/ruleset/domain/use-cases/__tests__/create-ruleset.use-case.spec.ts:142`
  and `:162`: missing `description` in two `CreateRulesetModel` inputs.

These files were not changed by this cleanup; types did not change. No rule disabled
or dependency added to bypass these errors.

An initial direct `pnpm --filter @apiora/frontend exec vitest run --globals` failed:
33 files failed, 49 passed, with 17 failed and 288 passed tests among those executed.
Observed causes: unbuilt `angular-ui` library and missing TestBed/JIT initialization
in direct launch. After building the library and using the existing Angular builder,
all 82 files and 431 tests pass. The first call is not counted as successful.

## Structural issues left for possible separate review

Large `publishLegacy`, `enqueueBatch`, `settleAttempt` transactions and job transition
are now spaced but retain their transactional units. Systematic extraction would
enlarge the diff and require lock/fencing review without demonstrated benefit for
this batch. Bundle compiler and configuration preparation also remain in their
current functions.

The large Piscina integration file could be split by scenario in a future targeted
cleanup; no setup duplication or container lifecycle change is introduced here.

Engine identity derives from built bytes: rebuilding recalculates it even for
presentation cleanup. No existing job identity, environment or data is rewritten.
The next coupled backend/linter launch must use the same build identity, as before.

## Complete inventory

“Cleaned” means different from local state at the start of this intervention, not
merely different from HEAD. “Unchanged” means audited without a new modification.
Pre-existing functional changes remain outside this cleanup.

### apps/backend

- **Cleaned** — `apps/backend/src/infrastructure/config/configuration.service.ts`
- Unchanged — `apps/backend/src/infrastructure/config/validate-env.ts`
- Unchanged — `apps/backend/src/infrastructure/database/lint-job.adapter.ts`
- Unchanged — `apps/backend/src/infrastructure/database/ruleset-catalogue-lock.ts`
- **Cleaned** — `apps/backend/src/infrastructure/database/ruleset-version.adapter.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/guideline.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/info-extension.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/lint-job.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/project-lint-state.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/project-spec-revision.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/project.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/ruleset-promotion.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/ruleset-version.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/ruleset.schema.ts`
- Unchanged — `apps/backend/src/infrastructure/database/schemas/workspace.schema.ts`
- **Cleaned** — `apps/backend/src/infrastructure/database/spec-revision.adapter.ts`
- **Cleaned** — `apps/backend/src/infrastructure/lint/check-job.adapter.ts`
- **Cleaned** — `apps/backend/src/infrastructure/lint/lint-transition.service.ts`
- **Cleaned** — `apps/backend/src/infrastructure/lint/lint.module.ts`
- **Cleaned** — `apps/backend/src/infrastructure/lint/ruleset-cache.service.ts`
- **Cleaned** — `apps/backend/src/infrastructure/lint/shadow-lint-producer.service.ts`
- **Cleaned** — `apps/backend/src/infrastructure/storage/local-fs-storage.adapter.ts`
- Unchanged — `apps/backend/src/infrastructure/storage/s3-immutable-object.ts`
- **Cleaned** — `apps/backend/src/infrastructure/storage/s3-ruleset-bundle.adapter.ts`
- **Cleaned** — `apps/backend/src/infrastructure/storage/s3-spec-snapshot.adapter.ts`
- **Cleaned** — `apps/backend/src/infrastructure/storage/storage.module.ts`
- **Cleaned** — `apps/backend/src/main.ts`
- Unchanged — `apps/backend/src/modules/oas-check/api/controllers/oas-check.controller.ts`
- Unchanged — `apps/backend/src/modules/oas-check/api/dtos/responses/check-oas-response.dto.ts`
- **Cleaned** — `apps/backend/src/modules/oas-check/domain/helpers/summarize-oas-diagnostics.ts`
- **Cleaned** — `apps/backend/src/modules/oas-check/domain/ports/check-job.port.ts`
- **Cleaned** — `apps/backend/src/modules/oas-check/domain/use-cases/__tests__/check-oas.use-case.spec.ts`
- **Cleaned** — `apps/backend/src/modules/oas-check/domain/use-cases/check-oas.use-case.ts`
- Unchanged — `apps/backend/src/modules/oas-check/oas-check.module.ts`
- **Cleaned** — `apps/backend/src/modules/project/api/controllers/project.controller.ts`
- **Cleaned** — `apps/backend/src/modules/project/api/filters/project-exception.filter.ts`
- Unchanged — `apps/backend/src/modules/project/api/mappers/requests/import-project-request.mapper.ts`
- Unchanged — `apps/backend/src/modules/project/api/mappers/requests/put-project-spec-request.mapper.ts`
- Unchanged — `apps/backend/src/modules/project/api/mappers/responses/project-lint-response.mapper.ts`
- Unchanged — `apps/backend/src/modules/project/api/mappers/responses/project-spec-response.mapper.ts`
- Unchanged — `apps/backend/src/modules/project/domain/models/import-project.model.ts`
- Unchanged — `apps/backend/src/modules/project/domain/models/project-lint.model.ts`
- Unchanged — `apps/backend/src/modules/project/domain/models/project-spec.model.ts`
- Unchanged — `apps/backend/src/modules/project/domain/models/project.model.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/models/run-project-lint.model.ts`
- Unchanged — `apps/backend/src/modules/project/domain/models/save-project-spec.model.ts`
- Unchanged — `apps/backend/src/modules/project/domain/ports/lint-job.port.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/ports/spec-revision.port.ts`
- Unchanged — `apps/backend/src/modules/project/domain/ports/spec-snapshot.port.ts`
- Unchanged — `apps/backend/src/modules/project/domain/services/__tests__/project-lint-scheduler.service.spec.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/services/project-spec-revision.service.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/services/ruleset-relint.service.ts`
- Unchanged — `apps/backend/src/modules/project/domain/use-cases/__tests__/create-project.use-case.spec.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/__tests__/import-project.use-case.spec.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/__tests__/save-project-spec.use-case.spec.ts`
- Unchanged — `apps/backend/src/modules/project/domain/use-cases/__tests__/update-project.use-case.spec.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/create-project.use-case.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/get-project-spec.use-case.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/import-project.use-case.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/list-projects.use-case.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/save-project-spec.use-case.ts`
- **Cleaned** — `apps/backend/src/modules/project/domain/use-cases/update-project.use-case.ts`
- Unchanged — `apps/backend/src/modules/project/project.module.ts`
- Unchanged — `apps/backend/src/modules/project/spi/adapters/__tests__/project.adapter.spec.ts`
- **Cleaned** — `apps/backend/src/modules/project/spi/adapters/project-lint.adapter.ts`
- **Cleaned** — `apps/backend/src/modules/project/spi/adapters/project.adapter.ts`
- Unchanged — `apps/backend/src/modules/project/spi/entities/__fixtures__/project-entity.fixture.ts`
- Unchanged — `apps/backend/src/modules/project/spi/mappers/project-domain.mapper.ts`
- Unchanged — `apps/backend/src/modules/ruleset/api/controllers/admin-ruleset.controller.ts`
- Unchanged — `apps/backend/src/modules/ruleset/api/dtos/requests/promote-ruleset-request.dto.ts`
- Unchanged — `apps/backend/src/modules/ruleset/api/mappers/responses/ruleset-response.mapper.ts`
- Unchanged — `apps/backend/src/modules/ruleset/domain/helpers/promotion-request-id.ts`
- Unchanged — `apps/backend/src/modules/ruleset/domain/models/ruleset.model.ts`
- **Cleaned** — `apps/backend/src/modules/ruleset/domain/ports/ruleset-version.port.ts`
- **Cleaned** — `apps/backend/src/modules/ruleset/domain/services/__tests__/seed-platform-default-ruleset.service.spec.ts`
- **Cleaned** — `apps/backend/src/modules/ruleset/domain/services/ruleset-catalogue.service.ts`
- **Cleaned** — `apps/backend/src/modules/ruleset/domain/services/seed-platform-default-ruleset.service.ts`
- **Cleaned** — `apps/backend/src/modules/ruleset/domain/use-cases/__tests__/sync-ruleset.use-case.spec.ts`
- **Cleaned** — `apps/backend/src/modules/ruleset/domain/use-cases/get-ruleset.use-case.ts`
- Unchanged — `apps/backend/src/modules/ruleset/domain/use-cases/sync-ruleset.use-case.ts`
- Unchanged — `apps/backend/src/modules/ruleset/ruleset.module.ts`
- **Cleaned** — `apps/backend/src/modules/ruleset/spi/adapters/ruleset.adapter.ts`
- Unchanged — `apps/backend/src/modules/ruleset/spi/mappers/ruleset-domain.mapper.ts`
- Unchanged — `apps/backend/src/shared/ports/app-config.port.ts`
- Unchanged — `apps/backend/src/shared/ports/immutable-object-reference.ts`
- Unchanged — `apps/backend/src/shared/ports/spectral-runner.port.ts`
- Unchanged — `apps/backend/src/shared/tokens/port.tokens.ts`
- Unchanged — `apps/backend/test/e2e/ruleset/rulesets.e2e.spec.ts`
- Unchanged — `apps/backend/test/integration/lint-job.integration.spec.ts`
- **Cleaned** — `apps/backend/test/integration/ruleset-catalogue.integration.spec.ts`
- **Cleaned** — `apps/backend/test/integration/spec-save.integration.spec.ts`
- Unchanged — `apps/backend/test/integration/spec-snapshot.integration.spec.ts`
- **Cleaned** — `apps/backend/test/integration/spectral-parity.integration.spec.ts`
- **Cleaned** — `apps/backend/test/support/legacy/project-lint-scheduler.service.ts`
- **Cleaned** — `apps/backend/test/support/legacy/ruleset-relint.service.ts`
- **Cleaned** — `apps/backend/test/support/legacy/run-project-lint.use-case.ts`
- **Cleaned** — `apps/backend/test/support/legacy/save-project-spec.use-case.ts`
- **Cleaned** — `apps/backend/test/support/legacy/spectral-runner.adapter.ts`
- Unchanged — `apps/backend/src/infrastructure/lint/ruleset-cache.service.spec.ts`
- Unchanged — `apps/backend/src/modules/ruleset/domain/use-cases/__tests__/get-ruleset.use-case.spec.ts`

### apps/frontend

- **Cleaned** — `apps/frontend/e2e/project-sync.spec.ts`
- **Cleaned** — `apps/frontend/src/app/core/oas-check/oas-check-api.service.spec.ts`
- **Cleaned** — `apps/frontend/src/app/core/oas-check/oas-check-api.service.ts`
- **Cleaned** — `apps/frontend/src/app/core/rulesets/rulesets-api.service.spec.ts`
- **Cleaned** — `apps/frontend/src/app/core/rulesets/rulesets-api.service.ts`
- **Cleaned** — `apps/frontend/src/app/core/rulesets/rulesets-catalog.service.spec.ts`
- **Cleaned** — `apps/frontend/src/app/core/rulesets/rulesets-catalog.service.ts`
- **Cleaned** — `apps/frontend/src/app/features/admin/pages/admin-rulesets/admin-rulesets.page.spec.ts`
- **Cleaned** — `apps/frontend/src/app/features/admin/pages/admin-rulesets/admin-rulesets.page.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/components/project-linter-panel/project-linter-panel.component.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/components/project-ruleset-picker/project-ruleset-picker.component.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/pages/project-info/project-info.page.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/services/project-lint-badge.service.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/services/projects.service.spec.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/services/projects.service.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/utils/lint/core/project-lint-display.util.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/utils/lint/core/project-lint-status.spec.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/utils/project-spec-persist.host.spec.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/utils/project-spec-persist.host.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/utils/resolve-project-create-error.util.spec.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/utils/resolve-project-create-error.util.ts`
- **Cleaned** — `apps/frontend/e2e/diagnostics-volume.spec.ts`
- **Cleaned** — `apps/frontend/src/app/features/projects/components/project-ruleset-picker/project-ruleset-picker.component.spec.ts`

### apps/linter

- **Cleaned** — `apps/linter/build.ts`
- **Cleaned** — `apps/linter/src/config.ts`
- **Cleaned** — `apps/linter/src/consumer.ts`
- **Cleaned** — `apps/linter/src/database.ts`
- **Cleaned** — `apps/linter/src/engine.ts`
- **Cleaned** — `apps/linter/src/linter.ts`
- **Cleaned** — `apps/linter/src/main.ts`
- **Cleaned** — `apps/linter/src/model.ts`
- **Cleaned** — `apps/linter/src/worker.ts`
- **Cleaned** — `apps/linter/test/config.spec.ts`
- Unchanged — `apps/linter/test/consumer.spec.ts`
- **Cleaned** — `apps/linter/test/engine.spec.ts`
- **Cleaned** — `apps/linter/test/s3.integration.spec.ts`
- **Cleaned** — `apps/linter/test/worker.spec.ts`

### packages/contracts

- Unchanged — `packages/contracts/src/common/error-response.ts`
- Unchanged — `packages/contracts/src/oas-check/check-oas.request.ts`
- **Cleaned** — `packages/contracts/src/oas-check/check-oas.response.ts`
- **Cleaned** — `packages/contracts/src/project/import-project.request.ts`
- **Cleaned** — `packages/contracts/src/project/project-lint.response.ts`
- **Cleaned** — `packages/contracts/src/project/project-spec.ts`
- **Cleaned** — `packages/contracts/src/ruleset/ruleset.schema.ts`

### packages/lint-persistence

- **Cleaned** — `packages/lint-persistence/src/catalogue-lock.ts`
- **Cleaned** — `packages/lint-persistence/src/contracts.ts`
- Unchanged — `packages/lint-persistence/src/index.ts`
- **Cleaned** — `packages/lint-persistence/src/lint-job.adapter.ts`
- Unchanged — `packages/lint-persistence/src/schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/guideline.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/info-extension.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/lint-job.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/project-lint-state.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/project-spec-revision.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/project.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/ruleset-promotion.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/ruleset-version.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/ruleset.schema.ts`
- Unchanged — `packages/lint-persistence/src/schemas/workspace.schema.ts`
- Unchanged — `packages/lint-persistence/tsup.config.ts`

### packages/lint-storage

- **Cleaned** — `packages/lint-storage/src/index.ts`
- Unchanged — `packages/lint-storage/tsup.config.ts`

### packages/oas-diagnostics

- **Cleaned** — `packages/oas-diagnostics/src/compare-lint-analyses.spec.ts`
- **Cleaned** — `packages/oas-diagnostics/src/compare-lint-analyses.ts`
- Unchanged — `packages/oas-diagnostics/src/index.ts`

### packages/oas-spectral

- Unchanged — `packages/oas-spectral/fixtures/business-reference-cases.ts`
- **Cleaned** — `packages/oas-spectral/src/business-reference.spec.ts`
- **Cleaned** — `packages/oas-spectral/src/ensure-default-ruleset-cache.ts`
- **Cleaned** — `packages/oas-spectral/src/git-clone-shallow.spec.ts`
- **Cleaned** — `packages/oas-spectral/src/git-clone-shallow.ts`
- Unchanged — `packages/oas-spectral/src/index.ts`
- **Cleaned** — `packages/oas-spectral/src/lint-openapi-off-thread.spec.ts`
- **Cleaned** — `packages/oas-spectral/src/lint-openapi-off-thread.ts`
- Unchanged — `packages/oas-spectral/src/lint-openapi-worker.ts`
- **Cleaned** — `packages/oas-spectral/src/lint-openapi.ts`
- Unchanged — `packages/oas-spectral/src/resolve-ruleset.ts`
- **Cleaned** — `packages/oas-spectral/src/ruleset-bundle.spec.ts`
- **Cleaned** — `packages/oas-spectral/src/ruleset-bundle.ts`
- Unchanged — `packages/oas-spectral/src/ruleset-ref-key.ts`
- **Cleaned** — `packages/oas-spectral/src/types.ts`
- Unchanged — `packages/oas-spectral/vitest.setup.ts`

### scripts/k6

- **Cleaned** — `scripts/k6/run-local.mts`
