# Phase 0 — minimal validation

16 October 2026. Branch: `feat/linter-v2`. No commit or push.
The first batch below was retained after YAGNI simplification. The 4 November addition completes the Business reference without another design phase.

## Retained changes

- `packages/oas-spectral/src/lint-openapi.ts`
- `packages/oas-spectral/src/resolve-ruleset.ts`

These files fix Spectral core ESM/CommonJS interoperability: classes re-exported through CommonJS are not always available as native ESM named exports. Namespace/default selection works with both formats. No business rule or diagnostic changes.

- `packages/oas-spectral/src/lint-openapi-off-thread.spec.ts`

The existing Vitest test is replaced with direct evidence: a local rule returns its executing thread ID. It must be positive and different from the test thread, even if Vitest uses a worker. A fallback on the test thread cannot satisfy this assertion. The test uses the built public package entry to load the actual distributed JavaScript worker. It therefore needs a prior build, already ensured by Turbo task dependencies. The probe rule is temporary and does not change the BPCE catalogue.

Existing architecture documents, audit and migration plan are retained. A01 locally confirmed source/dist divergence; artifacts were rebuilt from sources. No provenance or archiving system is added to the repository.

## Removed additions

- `scripts/lint/provenance.mjs`
- `scripts/lint/packaging.test.mjs`
- `docs/validation/linter-v2/evidence/before.json`
- `docs/validation/linter-v2/evidence/after.json`

This batch's additions to `.github/workflows/ci.yml` and `package.json` were reverted: both files matched HEAD. No extra CI gate, packaging command or dependency was retained.

## Checks executed on the simplified batch

| Command                                                                                                     | Result                                                                                                      |
| ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm exec turbo run build --filter @apiora/backend... --force`                                             | 5 successful tasks, none restored from cache: contracts, oas-diagnostics, oas-parser, oas-spectral, backend |
| `pnpm --filter @apiora/oas-spectral typecheck`                                                              | Passed (`tsc --noEmit`)                                                                                     |
| `pnpm --filter @apiora/oas-spectral test`                                                                   | 7 files, 38 tests passed                                                                                    |
| `pnpm --filter @apiora/oas-spectral exec vitest run src/lint-openapi-off-thread.spec.ts --reporter=verbose` | Worker regression test passed                                                                               |
| `pnpm --filter @apiora/oas-diagnostics test`                                                                | 3 files, 13 tests passed                                                                                    |
| `pnpm --filter @apiora/backend test --runInBand`                                                            | 47 suites, 164 tests passed                                                                                 |
| Native Node ESM/CJS smoke test described below                                                              | Imports and builtin diagnostic comparison passed                                                            |
| `git diff --check`                                                                                          | Passed                                                                                                      |

The one-off smoke test ran from `packages/oas-spectral` with Node in module mode: dynamic package import, require through `createRequire`, then `assert.deepEqual` comparison of `lintOpenApiContent` diagnostics on a small specification with the `oas-default` builtin. No permanent packaging script is needed.

The existing Vitest setup prepares the ruleset cache; it is not presented as a frozen BPCE corpus or hermetic parity guarantee. No frontend/e2e, Docker or remote workflow tests were rerun for this simplification. Business BPCE rules, scheduler and fallback behaviour are unchanged. No Piscina, new application or SQL migration. These results cover the first batch; the addition follows.

## 4 November 2026 addition — Business reference (0.3–0.5)

### Scope and files

- Added `packages/oas-spectral/fixtures/business-bpce/`: one tracked copy of the **22 files required** for Business release (about 201 kB, YAML and MJS functions, including local transitive imports), a small overlay, `valid.yaml` and a README. Universal and Arazzo are not copied. The existing Needs file is reused through a relative path.
- Added `packages/oas-spectral/src/business-reference.spec.ts`: six cases derived from one YAML, deterministic execution before/after Studio filtering, with network connections prohibited. Reuses Vitest, the current runner and existing filter; no framework or capture script.
- Added `packages/oas-spectral/src/__snapshots__/business-reference.spec.ts.snap`: expected Vitest results before/after filtering, HTTP contract fields, without positions or duplicate removal.
- Changed `packages/oas-spectral/vitest.setup.ts`: initialize the frozen local ruleset instead of `ensureDefaultRulesetCache`/Git clone.
- Deleted `packages/oas-spectral/vitest.ruleset-repo.ts`, whose download constants became unused.
- Updated this report. No CI, package.json, engine, existing rule or PostgreSQL changes in this addition.

### Actually identified ruleset

The **local** PostgreSQL catalogue was read in a read-only transaction ending in rollback: `bpce-business-api` is the platform default. Its catalogue overlay extends `main-businessapi-release-ruleset.yaml`, then Needs. Initial sandbox access failed (EPERM); the authorized read outside the sandbox succeeded. No secret was displayed and no data changed.

The fixture's 22 files were compared byte for byte with the catalogue: identical. Needs also matches the already tracked file. The backend cache reports BPCE commit `14005808ecd2f75f7c05c67f4625cb4e6542e65a`, and its corresponding files match the catalogue. No download or remote Git verification was performed. The README documents origin and JS functions without creating a provenance system.

Existing `resolve-ruleset.spec.ts` tests are retained and use the same local bundle. The simplified backend e2e ruleset (`spectral:oas` + Needs) does not represent Business and was not used as its reference.

### Frozen cases and results

| Case               | Raw / Studio diagnostics | Verified behaviour                                                                     |
| ------------------ | ------------------------ | -------------------------------------------------------------------------------------- |
| Business-compliant | 4 / 4                    | No Business errors/warnings; four info diagnostics for missing Needs steps             |
| Business errors    | 10 / 10                  | Title containing API, invalid version, empty operationId; errors and warnings retained |
| Security           | 6 / 6                    | Unknown OAuth2 scope detected by Spectral and the BPCE JS function                     |
| Documentation      | 6 / 5                    | Missing operation description; generic info removed by Studio                          |
| Complete Needs     | 1 / 1                    | No Needs diagnostics; existing extension conflict retained                             |
| Incomplete Needs   | 6 / 6                    | Apiora info retained by Studio and extension conflict retained                         |

**Observed functional limit:** BPCE `extensions-authorized` currently rejects `x-apiora-needs` even when correctly filled. Goldens record this behaviour; no rule was disabled or changed to conceal it. A Business-compliant contract without the extension therefore does not yield a completely empty list with the overlay: the four Needs info diagnostics remain expected.

Each case starts with an emptied Spectral cache, runs, then runs again after another input (A→B→A). Complete results, including order and positions, must be strictly identical across repetitions. Snapshots retain only code/severity/pointer/message, sorted by locale-independent string comparison. An engine exception cannot serve as a reference result. A probe prohibits socket connections and verifies none were attempted during the references.

### Checks actually executed

- `pnpm --filter @apiora/oas-spectral build`: ESM/CJS and declarations built successfully.
- `pnpm --filter @apiora/oas-spectral typecheck`: passed.
- `pnpm --filter @apiora/oas-spectral test`: **8 files, 44 tests passed**, including six references and the retained worker test.
- `pnpm --filter @apiora/oas-spectral exec vitest run src/business-reference.spec.ts --update`: initial creation and finalization of six snapshots, read before validation; not used for routine verification.
- `pnpm --filter @apiora/oas-spectral exec vitest run src/business-reference.spec.ts --sequence.shuffle --sequence.seed=42 --reporter=verbose`: **6 tests passed**, without snapshot updates, in a different order and with no network attempt.
- `pnpm --filter @apiora/oas-diagnostics test`: **13 tests passed**.
- Targeted Prettier on the test/setup: passed; BPCE files deliberately retained without reformatting.
- Comparison of 22 files and Needs against the catalogue: identical.
- `git diff --check`: passed; no diff in `.github/workflows/ci.yml` or root package.json.

### Limits and next step

Reference for the **local** default, not an attestation for remote deployments or projects explicitly selecting another ruleset. Six representative cases, not exhaustive coverage of rules, exceptions or external `$ref`; the YAML uses internal references only. No frontend/e2e, load, multi-process cache or Piscina tests claimed here. The future engine will compare results with these cases and goldens; any functional difference must be explicit.

Phase 0 is complete within this minimal scope. Stop for validation; next: phase 1, PostgreSQL foundations implementation. No new design, early migration, Piscina, commit or push.
