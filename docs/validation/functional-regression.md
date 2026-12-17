# Functional gate before P1

Baseline `745b8ae41662f5b7ab02965f0ed60758ecc78925` plus local test scripts. Node 24.15.0, pnpm 11.24, Chromium 140.0.7339.186. Use the [audit prerequisites](angular-performance-audit.md) with loopback-only test services, local PostgreSQL and S3, disposable data and ports 3107, 4200 and 4216 free. Never supply production credentials.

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
run cycle 1000:2.0 3000:3.0.3 10000:3.1.0 20000:3.1.0
for mode in limits boundary business interactions; do run "$mode" gate 1000; done
result=0
run gate "${BUNDLES:?offline fixtures required}" || result=$?
```

Start `cd apps/frontend && node_modules/.bin/ng serve --host 127.0.0.1 --port 4200` in another terminal after the production runs. Run sequentially to avoid promotion backlogs.

```bash
export E2E_BASE_URL=http://127.0.0.1:4200 E2E_SKIP_WEBSERVER=1 APIORA_REVIEW_STATE="$D/state.json"
(cd apps/frontend && node_modules/.bin/playwright test --workers=1 --output="$A/browser-results")
YAML_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/yaml-ast-final-review-live.mjs "$D/state.json"
MODELING_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/modeling-review-live.mjs "$D/state.json"
PATHS_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/paths-review-live.mjs "$D/state.json"
exit "$result"
```

For the two optional volume tests set `BENCHMARK_SESSIONS` to a private JSON file mapping `small` and `large` to `{baseUrl, token, projectId}` from this isolated API. Select two completed, current publications with different positive totals and resume both projects on Info. Rerun the same Playwright command with `e2e/diagnostics-volume.spec.ts`. Skips do not count as passes.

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

Hold P1 until these cases are resolved or explicitly adjudicated. These observations predate P1. No attribution to a specific earlier PR, production load test or mixed-version deployment is implied.
