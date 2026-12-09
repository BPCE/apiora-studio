# Shared Linter tab indicator

Date: 2026-12-09. Active branch: `feature/paths-reordering`.

## Consolidated work

The existing local schema compatibility fix was applied to this branch as
`ebb9fff` (equivalent patch to `cb7c111`). Preserved Paths work, tests, reports and
the manual fixture generator were restored from the named stash without conflicts.
The stash remains as a backup. This delivery does not publish or merge anything.

One prior Paths test classified scalar and reference roots as opaque. After
combining the branches, that assertion was aligned with the approved compatibility
fix: Empty/Scalar/Reference are editable, while Flag/Nullable/Identified remain
passthrough. The complete semantic round-trip assertion is retained. No additional
package production behavior is changed for the spinner feature.

## UI and data source

`ProjectPreviewTabsComponent` centralizes the Swagger UI, Guidelines and Linter
buttons on Info, Needs, Paths, Modeling, Security and Endpoints. The existing tab
styles are moved into that shared component; page-specific headers, export
buttons, splitters and panels remain in place. The existing small
`SpinnerComponent` is reused. Active-tab spinner/error colors inherit the tab text
color for contrast in both themes.

The component is a passive projection of actual `ProjectLintResponse` metadata:

- Queued/running replaces the counter with an animated spinner, on inactive or
  active Linter tabs.
- Only `canDisplayProjectLint`-eligible current complete results expose their
  count. Existing zero-count behavior remains unchanged.
- Failed analysis and HTTP summary failures stop the spinner and show the existing
  warning-circle icon with an accessible status label. Partial/outdated terminal
  metadata does not expose a historical diagnostic count as current.
- Accessible button name remains `Linter`; the nested status/error has its own
  label. Tab selection remains the parent page's existing state.

There is no new independently writable loading flag, tab timer, backend endpoint
or summary request initiated by the shared component.

## Existing tracker ownership and stale response fencing

The existing badge service already retrieves and polls summaries while the Linter
panel is closed. It now exposes the metadata it receives, rather than only the
count. Its existing request epoch and the server's requested generation fence
older responses, including responses from another project or an invalidated cycle.
A lower-generation terminal response cannot end polling while the latest accepted
summary is still pending. Refreshing the same project retains an already-known
pending state while the new real summary is in flight, avoiding a false spinner
stop. Old completed counts are cleared while the new state is requested.

Previously, mounting the Linter panel invalidated the badge tracker and started
its own summary polling. Simply displaying the badge status would then leave a
frozen indicator after the panel unmounted. On project pages, the panel therefore
reuses the existing page-owned tracker instead of starting another summary stream.
Standalone panels retain their previous summary-fetch/poll fallback. The page
owner is its existing DestroyRef; teardown releases it and fences late responses.
The panel's diagnostic pagination and its existing duration/elapsed-time displays
remain separate and retain their existing mechanisms.

The existing polling delay list and request budget are unchanged. Navigation
among the three preview tabs does not start summary requests once the page tracker
has a settled result. Switching away during an analysis leaves that existing
tracker running. The indicator reflects its last received API state; this feature
does not extend the existing polling budget or introduce background retries.

Save coalescing, revision-aware saves, model/Paths mutation handlers and linter
triggers are unchanged by this UI feature. A drag, cancellation or unchanged move
has no handler in the indicator and cannot invent a pending state; an already
running analysis continues to be displayed.

## Coverage

New unit tests cover passive rendering without a request, queued/running/current/
failed/stale states, server generation and frontend request epoch fencing, project
switch/logout clearing, summary HTTP failure, continuation after an older terminal
response, and pending continuity during refresh.

Seven Chromium scenarios use the real Angular application with intercepted API
responses and native panels:

- All six pages show queued and running indicators while Swagger UI or Guidelines
  is selected, then current counts when the analysis succeeds.
- Mounting and unmounting Linter keeps the existing page summary tracker alive.
- After success, tab navigation makes no additional summary GETs.
- Actual Code Editor input/save then drives a new failed analysis; old counts are
  hidden and the error icon replaces the spinner.
- Light/dark themes and the active-tab spinner were visually inspected.
- An intentionally delayed old HTTP success cannot stop a newer running analysis;
  only its current result replaces the spinner with the new count.

Local screenshots remain in `/tmp`, outside Git. Existing combined Paths and
Modeling tests additionally cover no-op/canceled drags, rapid saves, YAML safety,
primitive roots, schema aliases, request/response editing and Code Editor/export
round trips.

## Reproduction

```sh
pnpm --filter @apiora/studio-spec build
pnpm --filter @apiora/studio-spec test
pnpm --filter @apiora/frontend test --watch=false
pnpm --filter @apiora/frontend lint
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.app.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.spec.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.e2e.json
pnpm --filter @apiora/frontend exec playwright test
pnpm --filter @apiora/frontend exec ng build
```

No production backend, lint engine, hash, cache, jobs, worker, publication or
polling-interval configuration file is modified. No Angular budget or lint rule
is changed. The new shared component removes duplicated tab styles rather than
expanding page stylesheet budgets. Existing unrelated formatting defects in old
page code are preserved instead of formatting those pages outside this change.

## Final validation results

| Check                                                              | Result                                                                                        |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Frontend unit suite                                                | 579 passed across 96 files                                                                    |
| Studio specification suite                                         | 203 passed across 24 files                                                                    |
| Complete frontend Chromium suite                                   | 87 passed, 2 skipped, 0 failed                                                                |
| New Linter indicator Chromium scenarios                            | All 7 passed, included in the 87 above                                                        |
| Frontend lint                                                      | Passed; 4 existing accessibility warnings in the parameter editor and schema reference picker |
| New component, service tests and browser test lint                 | Passed without warnings                                                                       |
| Frontend application, unit-test and browser-test TypeScript checks | Passed                                                                                        |
| Studio specification build and typecheck                           | Passed                                                                                        |
| Angular production build                                           | Passed with existing third-party CommonJS warnings                                            |
| Initial Angular bundle                                             | 1,196,093 bytes; 3,907 bytes below the unchanged 1,200,000-byte budget                        |
| Git whitespace check                                               | Passed                                                                                        |

The combined executed suites contain **869 passed, 0 failed and 2 skipped** tests.
The two existing diagnostics-volume browser scenarios require `BENCHMARK_SESSIONS`
from an isolated backend validation session; those sessions were not supplied for
this frontend-only validation. They are not additional indicator scenarios.
Browser API responses were intercepted; no new real-backend lint-engine benchmark
or backend validation is claimed by this report.

Paths and schema compatibility changes are delivered together on
`feature/paths-reordering`, as requested after validation. The schema compatibility
fix is the separate commit `ebb9fff`. No merge or release is included.
