# Large contract support and admission safety

16 December 2026 · main `133e819` · [browser methodology and reproduction](angular-performance-audit.md#reproduce) · [evidence](angular-performance-baseline.json) · [proposed work](../tickets/angular-performance-engineering.md)

**NO GO for removing the 20,000-line guard.** The current proxy rejects cheap inputs and does not guarantee safe processing for every admitted document. There is no measured safety margin above it under deployment quotas. Keep both caps while addressing the confirmed round-trip failure, measuring amplification and qualifying a replacement. No protection or production code changed.

## End-to-end evidence

[Generator and checks](../../scripts/angular-performance-audit.mjs) at lines 132–261, 402–523, 584–640, 1231–1347 and 1348 onward. Synthetic Swagger 2.0 definitions or OpenAPI 3.0.3 / 3.1.0 component schemas. One GET, Customer and recursive CustomerLink, plus up to `min(500, floor(lines / 22))` item models with nested properties and a reference. A Unicode marker, YAML anchor and alias, padding comments and terminal `x-end` sentry. Sparse keeps only two models. Exact LF-separated lengths without a final LF. This stresses model count more than path count or deeply nested recursion. Above 11,000 lines model count saturates. Adding comments does not scale structural work linearly.

|   Lines | Models shape, all three versions | Sparse 3.1.0 | Separate 3.0.3 file picker, sparse |
| ------: | -------------------------------- | ------------ | ---------------------------------- |
|   1,000 | 3 complete                       | —            | —                                  |
|   3,000 | 3 complete                       | —            | —                                  |
|  10,000 | 3 complete                       | —            | —                                  |
|  19,999 | 3 complete                       | —            | Enabled                            |
|  20,000 | 3 complete                       | 1 complete   | Enabled                            |
|  20,001 | 3 refused                        | Refused      | Disabled                           |
|  30,000 | 3 refused                        | Refused      | Disabled                           |
|  50,000 | 3 refused                        | Refused      | Disabled                           |
| 100,000 | —                                | Refused      | Disabled                           |

`matrix` has 29 API admissions. 16 HTTP 201, 13 HTTP 400. Each complete run imported through `POST /v1/projects/import` with generated project title, read the exact source back via `GET /v1/projects/{id}/spec` and observed a successful current lint. Browser cold Modeling → preview → warm navigation → filter and clear → select Customer → edit name to displayName → tab out → one successful spec PUT with changed ETag → new successful non-stale publication → query prior publication (409) → download → reopen, select edited property and download again. All original document keys in persisted content and the full exported CORE values matched the expected mutation. The API can add Studio metadata. Equality checks include recursive reference strings, nested fields, alias values and the end marker. They cannot certify YAML trivia or alias identity in every serialization.

PostgreSQL job IDs matched 32 Piscina executions and 32 Spectral intervals by snapshot and enclosing time window, two of each per complete project. Tracing comes from the existing k6 preload. S3-compatible storage was exercised through the application with exact initial readback. No independent audit of every stored object. No silent truncation, unmatched revision in the boundary checks, unhandled page error or uncontrolled stall during the matrix. The synthetic Ace insertion stall is covered separately. HTTP 400 ends the test for that size. No downstream performance, editability or job capacity is inferred from rejection. The 100,000-line sparse stress reached only file processing and admission (200,548 UTF-8 bytes). No bypass or quota changes.

### Single-pass OpenAPI 3.1.0 samples

Times in ms. Import to HTTP response, cold and warm open, edit through two frames, then cumulative latencies from starting the edit to PUT response and to observed publication. The last two columns include the save window and overlap. Publication sampling interval 250 ms. See JSON for all versions, filtering, task times, initial publication and trace details.

|  Lines | Models | UTF-8 bytes | Import |   Cold / warm | Edit / longest task | PUT / publication | Diagnostics |
| -----: | -----: | ----------: | -----: | ------------: | ------------------: | ----------------: | ----------: |
|  1,000 |     47 |      19,847 |   62.8 | 304.5 / 209.5 |            63.8 / 0 |   696.4 / 2,004.8 |         413 |
|  3,000 |    138 |      59,400 |  109.7 |   444.1 / 296 |            81.9 / 0 |   707.8 / 1,746.7 |       1,232 |
| 10,000 |    456 |     197,795 |    251 | 848.2 / 680.1 |          132.3 / 82 |   859.3 / 1,379.1 |       4,094 |
| 19,999 |    502 |     361,597 |  293.2 |   926.6 / 763 |          148.6 / 95 |   909.6 / 1,949.3 |       4,508 |
| 20,000 |    502 |     361,613 |  329.8 | 916.9 / 747.6 |          148.2 / 96 |   932.9 / 2,236.4 |       4,508 |
| 20,000 |      2 |      40,547 |  148.4 |   289 / 196.6 |              81 / 0 |   735.4 / 1,777.4 |           8 |

At 20,000 lines, observed cold blocking 651 vs 82 ms, DOM after Swagger 10,429 vs 429. At 20,001 lines the sparse 40,549-byte contract fails on lines alone. 30,000 and 50,000 model-rich 3.1 inputs exceed both limits. Sparse probes isolate the line guard. `limits` also exercises 1,000-line base plus a comment of repeated `界`. 499,999 and 500,000 UTF-16 units (1,494,902 and 1,494,905 bytes) enabled submission, got 201, round-tripped exactly and published eight warnings each. 500,001 units (1,494,908 bytes) disabled the button and got 400. This checks character admission and publication only. The 100,000-unit UX threshold is independent.

### Confirmed boundary regression risk

> **P0 follow-up.** The measurements below describe the original build. The shared counter now treats a final LF or CRLF as the terminator of the last line. Each additional terminator counts an empty line. All characters still count toward the 500,000-unit limit. The current `boundary` scenario imports the unchanged download into a second isolated workspace, verifies HTTP 201 and compares the stored text byte for byte. Separate workspaces avoid duplicate project identities.

`edge` and `edge2` use the actual modal and downloaded file. Both selected a 20,000-line 3.1 YAML file, opened OAS Edit, read back identical content, navigated from Info to Modeling, changed a property twice, awaited the first PUT before the second edit with no intermediate wait for lint, then reopened successfully. Each saw the next revision advance by one, three succeeded jobs, matching Piscina and Spectral counts, and a final non-stale summary. PostgreSQL verified published generation and job equal requested generation and job, and published spec revision equals the project's current revision. This exercises close updates. It does not force overlapping writers or out-of-order completion.

Both saved texts contained 20,000 lines. Each downloaded YAML was **exactly the saved text plus a terminal LF**, with equivalent CORE values. Counting LF + 1 yields 20,001. Reselecting the download displayed the size error and disabled import. Direct admission of the same download returned HTTP 400 twice. No property loss observed, but a user cannot round-trip this valid export.

Trace from `packages/studio-spec/src/modeling-yaml-edit.ts:126–132` (Document serialization and exported projection), through `apps/frontend/src/app/features/projects/utils/project-spec-persist.util.ts:100–104,124` (trim on save) versus `utils/project-spec-session.write.ts:213–226` (session export), `pages/project-modeling/project-modeling.page.ts:720–722` and `pages/project-modeling/project-modeling-export.util.ts:4–12` (Blob receives existing string). The download helper itself does not append a newline. `packages/studio-spec/src/import-openapi.ts:17–46` preserves it. `packages/contracts/src/common/openapi-content-size.ts:11–26` counts it. Specify the policy before changing it. Never blanket-trim YAML, especially literal block scalars and explicit chomping. Verify CRLF, LF, trailing blank lines, BOM, JSON conversion and real content just over both boundaries.

## Limit inventory at the audited revision

Locations use repository paths. Within this section F means `apps/frontend/src/app/`, P means `F/features/projects/`, B means `apps/backend/src/`, L means `apps/linter/src/` and S means `packages/studio-spec/src/`. Defaults come from source. Deployment overrides remain unknown. Historical reasons are recorded only where supported. Other rationales below describe current effects and removal risk.

| Layer and source                                                                                                                                                                                                       | Effective limit and purpose                                                                                                                                                                                                                          | Risk if relaxed or misinterpreted                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared policy, `packages/contracts/src/common/openapi-content-size.ts:1–26`, #134 commit `4f7860a`                                                                                                                     | More than 20,000 lines or 500,000 JS string units. Empty counts zero, otherwise LF + 1. CRLF counts one LF, lone CR none. Comment cites Spectral and HTTP 502/timeouts. Operational guard with denial-of-service implications.                       | Threshold has no demonstrated discontinuity. Dropping it expands reachable parser, storage and lint work. Character counts do not bound decoded complexity.                                                                    |
| File import, `P/components/openapi-import-modal/openapi-import-modal.component.ts:145–185`, `S/import-openapi.ts:8–46`, `P/utils/openapi-import-size.util.ts:1–6`                                                      | .yaml, .yml, .json. Full FileReader text, BOM removal, parse trimmed text, mapping root, JSON-like input re-dumped with noRefs, then size check on normalized text. 100,000 units triggers large-document UX.                                        | No pre-read file byte ceiling found. Rejected files can already consume CPU and heap. Conversion may expand input. UX flag supplies no resource bound.                                                                         |
| Import API, `packages/contracts/src/project/import-project.request.ts:15–52`, `B/modules/project/domain/use-cases/import-project.use-case.ts:52–70`                                                                    | Zod min 1, shared units and lines. Use case checks before normalization and YAML validation for create or replace.                                                                                                                                   | Browser checks normalized YAML and API checks incoming content. Confirm post-conversion bounds for direct JSON before any policy changes.                                                                                      |
| Standalone OAS Check, `packages/contracts/src/oas-check/check-oas.request.ts:12–44`, `F/features/oas-tools/pages/oas-check/oas-check.page.ts:135,198`, `B/modules/oas-check/domain/use-cases/check-oas.use-case.ts:19` | Shares admission constants. `F/core/oas-check/oas-check-api.service.ts:35` first emission timeout 120 s. `F/features/oas-tools/utils/oas-check-results.util.ts:40–54` skips extra line enrichment at ≥100,000 units or >250 problems.                | Changing a shared constant also affects this route. Enrichment cutoff protects UI work, without capping generated diagnostics. This route was reviewed statically.                                                             |
| Save, `packages/contracts/src/project/project-spec.ts:21–29`, `B/modules/project/domain/use-cases/save-project-spec.use-case.ts:33–43`, `packages/oas-parser/src/check-openapi.ts:81–105`                              | Non-empty full string, parse and validate root before revision save. No matching import ceiling in this path.                                                                                                                                        | The import guard is not a universal bound on edited or legacy documents. Do not lock users out of existing data with a retroactive hard cap.                                                                                   |
| HTTP, `B/main.ts:17–25`, `B/common/consts/api.const.ts:10–14`, `apps/frontend/nginx.conf:15,37–47`                                                                                                                     | Nest Express, body parser disabled then JSON and URL-encoded 15mb. Comment documents default 100kb rejection. nginx 15m, connect 60 s, send/read 300 s.                                                                                              | Limits apply to the envelope including escaping. No Fastify setting applies here. Local proxy did not test nginx or the target ingress. Increasing transport limits alone increases allocation exposure.                             |
| Snapshots, `B/infrastructure/storage/s3-spec-snapshot.adapter.ts:19–41`, `packages/lint-storage/src/read-immutable-object.ts:13–65`                                                                                    | Whole UTF-8 payload, immutable length and hash verification, optional maxBytes defaults to Infinity.                                                                                                                                                 | Full buffers, decoded strings and graph coexist. Keep length and digest checks. No independent deployment bucket quota established.                                                                                            |
| Legacy object read, `B/modules/project/domain/use-cases/get-project-spec.use-case.ts:61–68`, `B/infrastructure/storage/s3-storage.adapter.ts:57–69`, `source-directory.ts:6–8`                                         | Legacy read uses 75 MiB archive guard. Source directory 10,000 files / 50 MiB is separate.                                                                                                                                                           | Neither threshold is an allowed size for new editable and lintable specs. Preserve archive and stream guards.                                                                                                                  |
| YAML integrity, `S/modeling-yaml-safety.ts:42–102`, `S/modeling-graph-safety.ts:2,14–69`                                                                                                                               | toJS maxAliasCount 100, shared identity checks, graph depth 256 and 1,000,000 nodes with expansion weights. Reject unsafe cycles, non-JSON values and precision hazards for Modeling.                                                                | Security and integrity boundaries. Alias expansion can be nonlinear. Recursive OpenAPI reference strings differ from object cycles. Do not relax protections.                                                                  |
| Installed parsers, `yaml/dist/doc/Document.js:293–300`, `js-yaml/dist/js-yaml.mjs:1115–1116`                                                                                                                           | Default conversion alias budget 100. js-yaml defaults for depth 100 and merge keys 10,000. Different parsers and entry points have different semantics.                                                                                              | Conversion limits are distinct from source byte and syntax processing budgets. Recheck installed versions and schema choices at each upgrade.                                                                                  |
| Browser, `P/utils/editor/yaml-editor-workbench.ts:499–548`, `P/components/swagger-preview/swagger-preview.component.ts:82–158,169–241`, `P/components/modeling-explorer/modeling-explorer.component.html:93`           | No separate contract byte limit found in these components. Full text reads, tree construction, stringify, temporary preview copy, recursive field rows and list DOM.                                                                                 | Can stall before transport or after successful save. Rendering and heap are independent constraints.                                                                                                                           |
| Linter input and admission, `L/config.ts:23–46,80–106`, `L/linter.ts:80–106,169–205`, `L/worker.ts:15–43,69,108–109`                                                                                                   | Default immutable snapshot and ruleset bundle 8 MiB each, configured separately (maximum 64 MiB each). Default one thread, no extra pool queue, 30 s task deadline covering input work, 30 s shutdown. S3 SDK two attempts.                          | Imported data may be editable yet unlintable. More queue or longer timeouts retain work and delay other tenants. Pool queue differs from durable queue.                                                                        |
| Worker memory, same files and `L/consumer.ts:374–389`                                                                                                                                                                  | 256 MiB V8 old generation per thread by default. CPU and constrained memory bound threads, reserve 128 MiB plus estimated 64 MiB/thread overhead. Cache 4 entries, recycle at 200 tasks or 16 versions. Heap-limit failure classified without retry. | Old generation excludes parent, native and external buffers. Recycling is no per-job RSS guarantee. `compose.yaml:57,74,114,157` PID controls and `compose.loadtest.yaml:51–62` lab quotas do not establish production memory. |
| Persistence and publication, `L/database.ts:7–12`, `L/config.ts:135–148`, `L/consumer.ts:274,334`, `packages/lint-persistence/src/publish-lint-job.ts:56–98`                                                           | Worker DB pool threads + 2, 5 s connect, statement and idle-in-transaction timeouts. Lease 30 s, heartbeat about lease/3, poll 1 s, backoff 1–60 s. Generation, source and job checks fence publication.                                             | Large inserts, transactions or stalled heartbeats can fail independently of Spectral. Keep retries, idempotency and stale-result rejection.                                                                                    |
| Results, `packages/contracts/src/project/project-lint.response.ts:59–82`, `P/components/project-linter-panel/project-linter-panel.component.ts:46,324–392`, `P/utils/lint/core/project-lint-poll.const.ts:3–7`         | Pages default 20, max 100, cursor up to 2,048 characters. About three minutes of UI polling. No aggregate generated diagnostic or stored byte budget identified on this path.                                                                        | Pagination controls response size only. Full evaluation, materialization, persistence and accumulated client arrays still scale. Never silently truncate results or report partial output as complete.                         |

## Separate admission from service capacity

The offline Business ruleset switched successfully on six projects. The largest measured shape produced 11,551 diagnostics in a median 471.7 ms of Spectral work and 1,843.5 ms to observed publication. The [previous worker-core benchmark](yaml-ast-final-review.json) lines 1153–1165 uses another shape at 50,000 lines, 119,990 diagnostics, median 28,978.9 ms and reported p95 29,877.0 ms. That leaves only about 123 ms relative to a 30 s deadline before accounting for different instrumentation, input I/O and deployment contention. It cannot certify end-to-end capacity. No production resource numbers, concurrent saturation or new 50,000-line Business execution are claimed.

A viable replacement needs four independent gates.

1. Bound raw file bytes before allocating large strings, HTTP body bytes including JSON overhead and normalized UTF-8 bytes after conversion. Characterize rejection and recovery for non-ASCII, pasted content, legacy revisions and direct clients before selecting thresholds.
2. Bound parse and projection cost, depth, alias expansion, model/operation and reference density. Keep current graph and YAML guards. Restrict expensive conversion before unbounded expansion. Validate that rejection preserves the last good revision and allows recovery.
3. Qualify lint separately under actual CPU and memory quotas. Sweep representative rulesets, pathological but safe synthetic shapes, concurrent tenants, cold workers, serialization, row counts, diagnostic bytes, DB latency, queue age, RSS and reclaim. Require documented headroom, graceful timeout and no stale or partial success. Preserve engine identity, hashing, cache, contracts, leases and fencing.
4. Only after explicit authorization, compare shadow classification on synthetic inputs with current decisions. Review each newly admitted class under the same end-to-end checks, with rollback and platform-approved budgets. Keep the guard if headroom, recovery or integrity cannot be demonstrated. No arbitrary substitute byte value follows from this sample.

## Admission and recovery

Keep existing snapshots readable. Before enforcing PUT limits, a local test wrote two
20,003-line contracts via PUT, read each back exactly and advanced revision 2 to 3
by reduction or replacement with the current ETag. Keep GET and revision replay
independent of write admission. Download the saved source before editing. Oversized
drafts stay local. Download the draft before leaving or reloading, then reduce it
or import a compliant replacement. Require the current ETag and a fresh save ID.
On conflict, retain the draft and reconcile against a fresh download. Never trim
a snapshot to fit. This read exception prevents data loss without admitting new
oversized revisions.

### Control inventory

Both ceilings are inclusive. Count JavaScript UTF-16 units including the BOM,
CR and LF. Count LF separators plus a final unterminated line. A terminal LF
does not add a line. Check the original string before conversion and the
resulting YAML before writing. File import strips one initial BOM after admission.

| Surface | Earlier behavior | Hardened behavior |
| --- | --- | --- |
| New project and title change | Generated YAML unchecked | Check the generated text before persistence |
| File and HTTP import | File conversion first, HTTP raw check only | Check both representations, including expanded JSON |
| Replace | Title rewrite could drop comments and bypass final bounds | Keep identical titles byte-stable, validate final YAML |
| PUT and autosave | Nonempty content only | Shared request schema, domain guard and local refusal before scheduling a write |
| OAS Check | Size guard on submit, schema counted Unicode differently | Same predicate on paste, request and use case |
| OAS Edit and project Ace | Unrestricted preview and draft propagation | Retain local text, suspend oversized preview or projection, allow raw download |

Use **Download original** in the project Code Editor for unmodified server text,
including private metadata. **Download unsaved draft** saves the editor text.
In standalone Edit use **Export**. Project recovery is session-local. A reload
can lose unsaved work. A deliberate title change can still serialize YAML.
Existing HTTP byte limits, parser checks, worker time and heap limits remain
independent. Admission does not promise a successful analysis.

### Local comparison

The [functional campaign](functional-regression.md) ran on the combined changes.
The baseline is the atomic import fix alone on `035ecd6`. Identical input hashes,
one production browser sample per size in milliseconds, concurrent local tests.
The save measurement includes debounce. These samples cannot establish a speedup.

| Lines | Import before | Import after | Save before | Save after |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 75.0 | 53.0 | 715.9 | 698.9 |
| 3,000 | 112.9 | 86.8 | 733.4 | 750.7 |
| 10,000 | 221.8 | 225.1 | 905.1 | 868.6 |
| 20,000 | 334.0 | 292.8 | 961.0 | 921.4 |

Each edit caused one PUT, one job and one execution. The boundary review
retained 20,000 lines at import, save and export, advanced one revision and
reimported in another workspace (201). All nine combinations of 19,999–20,001
lines and 499,999–500,001 UTF-16 units ran through real import, PUT, replacement
and standalone Check. The five rejected combinations left project, revision,
promotion and job counts unchanged. The four accepted analyses succeeded.
The isolated queue drained with 18 successes, 9 superseded jobs, no pending
promotions and no revision-zero projects after the additional title checks.

### Reordering and recovery

The persistence benchmarks retain the reorder, preview and revision-bound
AST checks. The table shows PUTs before reduction. Local time measures the
keyboard handler in Modeling and the moved row becoming visible in Paths.
These are different measurements on a development build.

| Editor | Lines | UTF-16 units | PUTs | Local time (ms) |
| --- | ---: | ---: | ---: | ---: |
| Modeling | 20,000 | 498,851 | 1 | 303.4 |
| Modeling | 50,000 | 868,889 | 0 | 1066.5 |
| Paths | 19,900 | 486,538 | 2 | 110.0 |
| Paths | 50,034 | 689,888 | 0 | 218.0 |

The original oversized fixtures remain unchanged. Both tests compare the
downloaded draft with Ace and check the reordered data, untouched stored
source and revision. Reducing the draft to 19,900 lines in Modeling or
19,800 in Paths leaves room for private metadata. Both save exactly once
and advance from revision one to two. The complete submitted YAML must fit
both ceilings. These fixture sizes do not define new limits.

### Regression decision

**GO for admission with the atomicity fix.** The final candidate passed
1,374 unit tests, 86 script tests, 102 integration tests, 76 backend E2E,
38 worker integration tests and 109 Playwright scenarios (100 mocked,
9 real-service). The production functional gate passed 20/20 with all three
verified historical bundles. Cycle, limits, boundary, business and interactions
had zero blocked or failed cases. Live YAML returned 304 with zero new jobs.
Modeling passed 26/26 and Paths passed 9/9. No mandatory tests were skipped.
Playwright retries were disabled.

During development, a reduced draft at the line ceiling could overflow after
metadata was merged. The tests now check the final persisted size. An earlier
parallel run on a different API port failed the seven Security fixture guards.
The full production campaign was repeated on the required loopback ports
without changing those assertions.

Builds and typechecks passed. Lint retained four existing accessibility
warnings. Prettier still flags existing markup in Info, Endpoints, Needs
and Security. The added project ID bindings match the formatter.

## Complete-source admission after a public editor change

Review baseline `63cfa487f3f57564562f6cb227fb0dbcc1006028`. Uncommitted P0 on `fix/contract-metadata-admission-boundary`. See the [functional record](functional-regression.md#studio-metadata-admission-boundary) for the candidate identity and checks.

| Representation | Ownership and checks |
| --- | --- |
| Imported or replacement YAML | The complete submitted source must fit admission. External contracts may have no Studio blocks. |
| Ace buffer | Editable public YAML. A local size check provides early feedback. Passing it cannot authorize a save. |
| Export | The public projection, preserving source layout. Private root extensions are excluded. |
| Private Studio blocks | Existing form state, including explicit empty values, belongs to the project. A form edit can change it without a public change. |
| Complete working YAML | The session reconciles public edits with private state. This is the PUT candidate and the recovery download when hidden content pushes it over budget. |
| Durable YAML | Only a verified revision advances the saved state. Rejected local content does not replace the snapshot. |

The initial page code already built persisted YAML from form snapshots. The session split in #73 retained that design. The round-trip work in #232 protected public text and the admission hardening in #285 checked the full save body before sending it. The original boundary test renamed a property through the targeted Modeling AST. It never invoked all six pages' shared Code Editor rebuild path.

A fresh external import had no private blocks. The editor kept 20,000 lines after one keypress. Rebuilding the form synthesized Needs (12 lines), Endpoints (3), Modeling request bodies (3), responses (3) and parameters (3). These were new default values, not duplicates or user-supplied metadata. The complete candidate measured 20,024 lines. The browser correctly refused it before HTTP. Both client and backend enforce the same complete-source limit of 20,000 lines and 500,000 UTF-16 units. A final LF terminates the last line.

Hydration now uses the supplied complete content. Code edits use actual session metadata without serializing every form. The merge retains original private text for edits before or after hidden regions when stripping the result reproduces the exact requested public source. General replacements still use the existing semantic merge if that check fails. Do not infer arbitrary source-layout preservation for edits spanning multiple private regions. Form changes retain their separate write path.

When real private content causes overflow, retain the draft, offer the complete download, warn before leaving and require reduction. The PUT guard, ETag, revision, upload and publication protocols are unchanged. Studio metadata always counts.
