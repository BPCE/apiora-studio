# Lint contract tests — final delivery validation

Date: 2026-12-07. Branch: `feature/modeling-improvements`.
Scope: tests, fixtures and validation documentation only. No production linter,
frontend, backend, worker, hashing, cache, jobs, revision or publication code changes.

## Isolated reference reproduction

A detached Git worktree at `6eeca3c` was created outside the active workspace
with `git worktree add --detach /tmp/apiora-lint-contract-reference 6eeca3c`.
This checkpoint precedes all five accepted Modeling implementation commits. Its
own studio-spec source was built, workspace package links resolved inside that
worktree, and unchanged external dependencies were reused. Backend E2E setup used
its own test PostgreSQL/storage; Angular ran on a separate port. Reference runs
were explicitly repeated under Node **24.15.0**, matching the active workspace.
Neither the active branch nor production code was changed by these experiments.

| Reference experiment | Backend | Browser |
| --- | ---: | ---: |
| Original tests/fixtures on `6eeca3c` | 4 failures | 2 failures |
| Corrected tests/fixtures on the same reference | 4 passes | 2 passes |

The original backend failures are the same undefined `diagnostics.filter/length`
assertions. The original browser failures render the error state immediately,
because the mock summary lacks `publicationId`, `requestedJobId`,
`requestedGeneration` and `total`. Reproducing and correcting them on the earlier
reference confirms their independence from the five Modeling changes. The
reference worktree's only temporary source edits after reproduction were copies
of the two test files; no production implementation was altered.

## Test changes and preserved guarantees

`get-project-lint.e2e.spec.ts` now validates summaries against
`ProjectLintResponseSchema` and explicitly forbids inline `diagnostics`. Its
helper reads bounded diagnostic pages from `/lint/diagnostics`, using exactly the
publication advertised by the summary. Every page must carry that publication;
all pages must match the summary total without duplicate ordinals. Polling waits
for a current, complete, succeeded publication instead of accepting an old timestamp.

The original checks remain: no error-level diagnostics for a new project, actual
Spectral `operation-operationId` diagnostics after PUT, immediate invalidation on
another PUT, and the Apiora-only info/hint policy with matching summary counts.
The invalidation case additionally verifies a new requested job/generation,
publication masking and empty current counts while stale, HTTP 409 for the old
publication both before and after the next result, and a distinct complete new
publication. A `finally` block restarts the stopped test consumer even when an
assertion fails, preventing cascading failures in subsequent cases.

`project-sync.spec.ts` uses a typed summary fixture and a separate diagnostics
endpoint. The historical variant first loads a real mocked complete publication
into the component, then triggers a normal Info edit/save to enter running.
Both variants verify running, failed, stale succeeded and current succeeded:
old rows disappear, failed stops busy UI and polling, stale results never fetch
diagnostics, and current results fetch/display only the new publication. Thus an
invalid fixture or generic error fallback cannot satisfy the whole scenario.

## Negative controls (not production changes)

Two deliberate HTTP-contract faults were injected only into the isolated copies
of the tests/fixtures, retaining their assertions:

1. A diagnostics response's publication UUID was replaced with another valid UUID.
   The backend test failed at the publication equality assertion.
2. The failed summary response was changed to running. The browser test failed
   waiting for the terminal failure message; it observed ongoing analysis instead.

Both controls were repeated under Node 24.15.0. Their expected failures are
experimental evidence, not unresolved failures in the final suite. Three backend
cases were deselected by `--testNamePattern` for that single negative probe; they
are all executed in the final full backend run. No assertion, timeout, snapshot,
production behavior, lint rule or budget was relaxed to obtain a pass.

## Full workspace verification

Final consolidated counts are recorded in
`lint-contract-test-alignment-results.json`. Repeat executions of the same suite,
reference failures and negative controls are not double-counted as final tests.

| Suite | Passed | Failed | Ignored |
| --- | ---: | ---: | ---: |
| Frontend unit/component | 555 | 0 | 0 |
| Workspace libraries (including studio-spec 185 and angular-ui 19) | 352 | 0 | 0 |
| Backend unit | 176 | 0 | 0 |
| Backend integration (isolated PostgreSQL/S3) | 85 | 0 | 0 |
| Backend E2E | 70 | 0 | 0 |
| Worker unit | 31 | 0 | 0 |
| Worker integration (isolated PostgreSQL/S3) | 38 | 0 | 0 |
| Frontend browser (including opt-in real diagnostics cases) | 54 | 0 | 0 |
| **Total** | **1,361** | **0** | **0** |

The two opt-in diagnostics-volume cases are included using explicit private
isolated sessions with 5 and 1,000 diagnostics. They are not skipped. Their session
credentials and screenshots remain outside Git. One earlier full browser launch
was interrupted by a development-server reload during a concurrent build; it was
rerun without a parallel build, preserving the benchmark's assertions.

All 16 workspace build tasks pass (backend, frontend, packages, docs and
Storybook). All 14 lint tasks and 22 typecheck tasks pass, along with frontend
app/spec/E2E TypeScript checks and changed-file formatting. Existing accessibility,
CommonJS, documentation-link and warning-budget notices remain; the pre-existing
modal-template formatting defect remains outside this diff.

The frontend initial bundle is **1.19 MB**, below the unchanged **1.20 MB** error
budget. The existing 900 kB warning remains. No Angular budget or lint configuration
was modified. No new optimization or production fix was introduced.

## Reproduction commands

Run from the appropriate checkout with Node 24 and the existing dependencies:

```sh
pnpm --filter @apiora/backend exec jest --config test/jest-e2e.json --runTestsByPath test/e2e/project/get-project-lint.e2e.spec.ts
pnpm --filter @apiora/frontend test:e2e project-sync.spec.ts --grep 'terminal lint failure'
pnpm --filter './packages/*' test
pnpm --filter @apiora/frontend test --watch=false
pnpm --filter @apiora/backend test --runInBand
pnpm --filter @apiora/backend test:integration
pnpm --filter @apiora/backend test:e2e
pnpm --filter @apiora/linter test
pnpm --filter @apiora/linter test:integration
# BENCHMARK_SESSIONS must point to a private isolated sessions file for both volume cases.
pnpm --filter @apiora/frontend test:e2e
pnpm build:all
pnpm lint
pnpm typecheck
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.app.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.spec.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.e2e.json
```

The temporary reference worktree and isolated review services are cleaned up after
verification. `origin/main` remains release `1bc1bb3`; compatibility is checked
using a virtual merge tree without merging the branch. A separate local
`test(lint): align integration tests and fixtures with current lint contract`
commit records this correction. No push, merge, force push or release is performed.
