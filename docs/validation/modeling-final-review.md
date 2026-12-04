# Modeling final diff review and real save/lint validation

Date: 2026-12-04. Reviewed commit: `093ea51` on
`feature/modeling-improvements`, compared with `main` (`acac9fb`).

The user subsequently reopened the scope to implement both P0 fixes. The current
[P0 validation](./modeling-p0-validation.md) supersedes the deferred-P0 statements
below; those statements remain as historical review checkpoints.

## Review outcome

No new blocking regression was found in the requested feature paths. The initial
review added regression tests and validation tools/documentation only. The later
UX follow-up below also changes Modeling application code. Neither changes the
linter, its hashes/cache/job/worker mechanisms, or implements a deferred P0–P3
recommendation. No new commit is made before user review.

The two known P0 issues remain real limitations of ordinary visual form edits,
not guarantees this feature can claim to have resolved. Both are now reproduced
and have distinct ticket specifications:

- [Preserve unsupported schemas](../tickets/modeling-p0-preserve-unsupported-schemas.md).
- [Safely handle YAML aliases/cycles](../tickets/modeling-p0-safe-yaml-aliases.md).

The governing invariant for both tickets is that a targeted edit must not silently
alter any unrelated subtree, even when the editor cannot represent it.

## Targeted diff checks

| Concern                         | Evidence and result                                                                                                                                   |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Property creation/update/delete | Added browser lifecycle coverage for Swagger 2, OAS 3.0 and OAS 3.1; supported neighboring schemas remain unchanged                                   |
| Stable identifiers              | Moving the existing field objects preserves their IDs; browser and real API probes retain model/field IDs throughout reordering and acknowledgements  |
| Selected model                  | Model selection remains unchanged when a different model is moved; checked in browser and live API scenarios                                          |
| Expansion                       | An explicitly collapsed object remains collapsed after reordering/saving; existing field IDs and expansion flags survive                              |
| Canonical/YAML coherence        | Live probes compare the canonical object with parsed export YAML and the public part of the persisted snapshot                                        |
| Code Editor/export              | Actual Code Editor text and downloaded files are checked against the session for Swagger 2, OAS 3.0 and OAS 3.1                                       |
| Cancel/no-op                    | Real pointer movement with Escape and a return to the original position causes zero PUTs, jobs and Spectral runs                                      |
| Stale acknowledgement           | Existing unit tests plus a real response delayed by 350 ms preserve the newer local session and final saved revision                                  |
| Concurrent writer               | An external accepted PUT followed by a stale browser PUT returns 412; the server retains the external write and the browser retains its dirty draft   |
| Contract semantics              | Pure moves compare parsed public documents before/after, independent of mapping insertion order; comments and sibling metadata are covered separately |
| OAS versions                    | Supported property lifecycle covered in three versions; real saves/lint/Code Editor/export covered for Swagger 2, 3.0.3 and 3.1.0                     |

Stable IDs here refer to the current Modeling session. Fresh hydration can
regenerate form IDs as it already did before this feature. This review does not
claim persistent editor identity/expansion across a completely new page session.
Property selection is intentionally cleared after a field move because its old
index path could identify a different field; selected model and expansion remain.

## Real environment and measurement method

A separate real Nest backend runs on port 3107 with a dedicated PostgreSQL
database, local S3 bucket and filesystem directory. Chromium runs the actual
Angular workspace and forwards its API traffic to this backend, without stubbing
responses. The existing user's database, projects and worker are untouched.

The normal compiled worker, engine identity, queue and publication code are used.
The existing opt-in `scripts/k6/trace-pipeline.mjs` observer records actual
`Spectral.run` calls in Piscina workers. It changes no linter source or cache/job
policy. A small self-contained Spectral rule generates deterministic missing
property-description diagnostics across all three OAS fixtures. Counts prove the
real pipeline, but do not claim performance parity with every Business ruleset.

Initial import jobs and the independent creation-promotion job are allowed to
finish before measuring each scenario. This matters: an earlier trial saw a
creation job arrive during a drag even though there was no PUT. Its request ID
and unchanged revision identified a creation producer, not a drag producer. The
steady-state measurements exclude these setup jobs, not production behavior.

Jobs/revisions/statuses come from PostgreSQL; accepted/rejected requests from
HTTP; actual Spectral runs from the observer, not inferred from job counts.
After quiescence, the published revision/job/generation is checked against the
latest snapshot. Diagnostic paths and source lines are checked against that YAML.

## Pipeline analysis

1. Pointer movement is handled by CDK only. No Modeling save or lint call is
   emitted by movement, cancelled drops or unchanged positions.
2. A valid drop moves YAML nodes, updates the canonical session atomically, and
   calls the existing save host's `enqueue()` once.
3. Drops use the immediate queue. Ordinary property edits use the existing
   600 ms autosave debounce. Both share serialized persistence.
4. The serial queue resolves the latest session at the start of each queued
   request and skips content equal to the last acknowledged save. This can
   coalesce intermediate queued edits, but is not a drop debounce.
5. The frontend sends an `If-Match` revision ETag and a `saveRequestId` UUID.
   Uncertain retries replay the same identity/precondition. A 412 freezes that
   write stream instead of silently merging another writer's YAML.
6. `SpecRevisionAdapter.save()` verifies the snapshot hash, fences the expected
   revision, inserts the immutable revision and requests lint in one transaction.
   The later project-step PATCH and badge GET do not request another lint job.
7. SHA-256 covers exact UTF-8 YAML bytes, not a semantic or sorted-key object.
   Reordering and serialization changes therefore change the snapshot identity.
   Replaying the same saveRequestId reuses its acknowledgement; a new request ID
   can create a new revision/job even for bytes seen in an older revision.
8. The worker caches compiled rulesets by engine/resolver policy/bundle identity.
   It does not cache previous snapshot analysis results. Each dispatched task
   runs Spectral on the actual snapshot; a cache hit is not a reused lint result.
9. Requesting a newer generation supersedes older queued jobs. Running jobs can
   finish analysis or be aborted when their lease/currentness check fails.
   Claims, renewals and publication all fence requested generation, revision,
   ruleset, engine/protocol and lease identity.
10. A completed obsolete analysis cannot become the current publication. Summary
    and diagnostic reads require the current publication; latest diagnostic
    positions are produced from the latest YAML rather than reusing old lines.

Code references: `project-modeling-order.util.ts`, `orderCommitted()` in the
Modeling page, `project-spec-persist.host.ts`, `project-spec-save.queue.ts`,
`ProjectsService.saveSpec()`, `SpecRevisionAdapter`, `request-lint.ts`,
`claim-lint-job.ts`, `settle-lint-attempt.ts`, `worker.ts` and
`project-lint-read.queries.ts`. These pipeline files are reviewed, not modified.

## Real scenario results

The accompanying [machine-readable results](./modeling-final-review-results.json)
contain the measured IDs/hashes and individual assertions, using synthetic test
projects only. Credentials and connection strings are excluded.

| Scenario                              | Browser PUTs | New jobs | Actual Spectral runs | Job status after quiescence |
| ------------------------------------- | -----------: | -------: | -------------------: | --------------------------- |
| Single move                           |            1 |        1 |                    1 | succeeded                   |
| Cancelled drag                        |            0 |        0 |                    0 | none                        |
| Same position                         |            0 |        0 |                    0 | none                        |
| Ten rapid reorders                    |            2 |        2 |                    2 | superseded, succeeded       |
| Move then property edit               |            2 |        2 |                    1 | superseded, succeeded       |
| Move then inverse (order restored)    |            2 |        2 |                    1 | superseded, succeeded       |
| Inverse with delayed acknowledgement  |            2 |        2 |                    2 | succeeded, succeeded        |
| External write then stale browser PUT |            1 |        1 |                    1 | succeeded                   |
| OpenAPI 3.1 move                      |            1 |        1 |                    1 | succeeded                   |
| Swagger 2 move                        |            1 |        1 |                    1 | succeeded                   |

In the conflict scenario the one browser PUT is rejected with 412. Its zero jobs must be distinguished from the one accepted external-writer PUT/job shown in the total.

The single, cancelled and same-position scenarios use real pointer drags. Rapid/inverse scenarios use the accessible keyboard handles through the same committed-reorder/save path.

Counts are observations under this local scheduling, not fixed limits. Obsolete
jobs can be superseded before dispatch (zero Spectral runs) or after analysis
starts. In particular, two jobs can mean one or two actual analyses. The
observer distinguishes these cases.

The inverse scenario explicitly waits until the first move is rendered before
issuing the opposite move and verifies the original property order is restored.
The public document has the same semantics afterward; byte identity may differ
because serialization normalizes presentation/trailing whitespace. Such a return
is not an idempotent retry of the original save, and must not silently reuse old
positions or bypass the normal revision protocol.

## Optimization proposal

The current behavior is architecturally valid: accepted YAML revisions are linted
and obsolete publication is fenced. There is measurable intermediate work during
rapid edits. A separate [frontend save-coalescing proposal](../tickets/modeling-save-coalescing-optimization.md)
defines a bounded scheduling investigation without changing lint identity or
ignoring order-only changes. No optimization is implemented here.

## Reproduction

Build backend/linter artifacts normally, with PostgreSQL and S3 running locally.
Then, from the repository root:

```sh
node scripts/modeling-review-environment.mjs start
# Use the private directory printed by the command; do not commit its state.json.
node scripts/modeling-review-live.mjs /tmp/apiora-modeling-review-<id>/state.json
node scripts/modeling-review-environment.mjs stop /tmp/apiora-modeling-review-<id>
```

The private state file contains the synthetic workspace token/DB connection and
is mode 0600 under a mode 0700 directory. Only the sanitized report belongs in
version control. `stop` is restricted to that harness's test resource names;
retain measurement evidence before cleanup.

```sh
pnpm --filter @apiora/frontend test --watch=false
pnpm --filter @apiora/frontend test:e2e modeling-improvements.spec.ts
node scripts/modeling-p0-repro.mjs
node scripts/modeling-p0-repro.mjs cyclic
```

The P0 commands are defect characterizations, not fixed-behavior regression tests.
They do not change production code or save the damaged output.

## Final checks for the review additions

- 514 frontend unit tests passed (including save identity and stale acknowledgement tests).
- 153 studio-spec tests passed.
- Frontend lint passed with four existing warnings; E2E lint/typecheck and changed-file formatting passed.
- Production frontend build passed with existing bundle-size/CommonJS warnings; `git diff --check` passed.
- 13 browser regression tests passed, including the three-version property lifecycle.
- 10 isolated real-backend scenarios passed, including all six requested cases,
  delayed acknowledgement, concurrent writer and OAS 3.1/Swagger 2.
- Both deferred P0 defects reproduced with the characterization script.

The review changes are deliberately left uncommitted for approval of these results.

The test API and worker were stopped and all three temporary review databases and
buckets (including setup trials) were removed after retaining sanitized evidence.
The original frontend and backend readiness endpoints still returned HTTP 200.

## UX follow-up: compact arrays and new model creation

Primitive and reference arrays now render a single row (`photoUrls: [string]`,
`tags: [Tag]`, `users: [User]`). Anonymous object items, nested arrays and
composition items retain their recursive tree. This rendering change does not
patch the underlying fields, their expansion state, or the document.

The array info action edits array metadata; the separate sliders action opens
**Array items details**, including item type/reference and scalar constraints.
The array dialog exposes `minItems`, `maxItems` and `uniqueItems` through the
existing `fieldExtras` representation. Required-property controls are hidden for
structural items. Their delete button is removed and the tree also rejects an
item-removal event, including at the root of an array model, in all three OAS
versions. Whole array properties remain removable.

Indentation now increases by 20 px per level rather than accumulating the depth
at every recursive wrapper. Property names share a responsive width and full-name
tooltip; leaf rows reserve the caret column. Narrow panels hide checkbox text and
keep controls available through the existing horizontal tree scroll area. Colors,
components and drag/drop behavior remain unchanged.

New model creation inserts one YAML node at the start of the native schema map
(`definitions` or `components.schemas`). Existing YAML nodes, comments, unknown
schema keywords and studio extensions are retained. The canonical document,
export and persisted YAML are updated in one session revision and the existing
save queue is invoked once. There is no Angular sort or second ordering mutation.
Invalid schema maps and duplicate names are rejected without committing.

Creation selects the model, clears the existing search filter, activates the
existing rename state, focuses/selects the input and resets the list to the top.
Existing model objects retain their IDs and relative order. Tests verify saving,
Code Editor, reload and the actual downloaded export for all three OAS versions.

Files changed for this follow-up (under `apps/frontend`):

- `components/modeling-fields-tree/modeling-field-row.component.{ts,html,scss}`
- `components/modeling-fields-tree/modeling-fields-tree.component.{ts,spec.ts}`
- `components/modeling-field-detail-modal/modeling-field-detail-modal.{component.ts,component.html,service.ts}`
- `components/modeling-explorer/modeling-explorer.component.ts`
- `pages/project-modeling/project-modeling-actions.util.ts`
- `pages/project-modeling/project-modeling-order.util.{ts,spec.ts}`
- `pages/project-modeling/project-modeling.page.ts`
- `e2e/modeling-ux.spec.ts`

Component and page paths above are relative to
`src/app/features/projects/`. No backend or linter source was changed.

The browser suite uses the real Angular application with a mocked HTTP persistence
adapter. The real-backend measurements earlier in this report precede this UX
follow-up; they were not repeated for these frontend changes. Existing deferred
P0 limitations of ordinary visual form edits remain, including subsequent model
renames; targeted insertion does not constitute a general P0 fix.

Follow-up verification results:

- 534 frontend unit tests passed (90 files; 20 additional tests).
- 19 browser tests passed (13 existing Modeling regressions plus six UX scenarios).
- Viewport/panel resizing checked at widths 1600, 1100 and 800 px, including
  long nested property names and non-overlapping controls. Local visual evidence:
  `/tmp/modeling-ux-1600.png`, `/tmp/modeling-ux-1100.png`, `/tmp/modeling-ux-800.png`.
- Frontend lint passed with the same four existing warnings; new E2E lint passed.
- App, unit-test and E2E TypeScript checks passed.
- Production frontend build passed with existing bundle-size/CommonJS warnings.
- Prettier passed for the other changed source/test files. Its whole-file check
  still flags `modeling-field-detail-modal.component.html`; checking the unchanged
  HEAD version with the same config reproduces that formatting failure. The
  unrelated template indentation was intentionally retained, and the added block
  follows its surrounding indentation.
- `git diff --check` passed. No commit or push was performed.

## Delivery readiness verification — 2026-12-04

The user accepted the real-backend review and save/lint measurements. Those
measurements remain the evidence for the unchanged backend pipeline; no repeat
run or pipeline optimization was needed. Both P0 ticket scopes are accepted for
separate work. Save coalescing remains a proposal only.

The UX implementation already present in the working tree was reviewed rather
than reimplemented. All eight final requests are covered: compact primitive/ref
arrays, separate array/items controls, structural item deletion protection,
responsive columns, native first-position creation, automatic selection/rename,
stable existing model order and one creation save. The creation browser test now
observes another 1,200 ms after persistence, beyond the existing 600 ms property
autosave debounce, and still requires exactly one PUT before renaming.

Fresh checks on the final working tree:

| Check                                   | Result                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| Frontend unit tests                     | 534 passed, 90 files                                                              |
| Studio-spec unit tests                  | 153 passed, 16 files                                                              |
| Modeling browser regressions + UX       | 19 passed; actual Angular/Chromium with mocked HTTP persistence                   |
| Frontend lint                           | Passed, four existing accessibility warnings                                      |
| Modeling E2E lint                       | Passed                                                                            |
| Application, unit and E2E TypeScript    | Passed                                                                            |
| Frontend production build               | Passed, existing bundle-size/CommonJS warnings                                    |
| Changed frontend source/test formatting | Same single pre-existing modal-template failure described above; other files pass |
| Whitespace errors                       | `git diff --check` passed                                                         |

The latest drag/drop benchmark again produced one save and one Swagger render
per drop for 1,001/3,001/10,001-line contracts (handler measurements approximately
24/39/105 ms). These are local observations, not a production latency guarantee.

Git delivery inventory:

- Active branch: `feature/modeling-improvements`.
- HEAD: `093ea51d6236113a5867e99339cfd75c85164555`,
  `feat(modeling): support nested compositions and persist schema ordering`.
- This is the only feature commit above the branch base `acac9fb`.
- A live `git ls-remote` read confirmed the remote feature branch has the same
  HEAD. There are no unpublished feature commits yet.
- Refreshed `origin/main`: `1bc1bb337d99cd3ec2b98d112c43af2b655cb239`,
  `chore(main): release 0.31.0 (#177)`. Its only additional changes are
  `.release-please-manifest.json`, `CHANGELOG.md` and `version.txt`.
  The branches are one commit ahead/one behind relative to each other; no
  merge or rebase was performed.
- The working tree still contains the UX changes, regression tests, review
  reports, two P0 ticket documents, optional optimization proposal and validation
  scripts. These are not staged or committed; existing local work was retained.
- There is no backend/linter source diff, including relative to the feature base.
  Hashing, cache, deduplication, jobs and workers are unchanged.
- No new commit, push or merge was performed. Delivery awaits final user approval.

## Authorized delivery

The functional/technical review is accepted and the feature scope is closed.
The UX and regression changes are committed as `43023e8`
(`feat(modeling): improve array editing and model creation workflow`). Audit
reports, sanitized measurements, reproducible validation scripts and the separate
technical tickets are delivered in a second Conventional Commit.

Final delivery checks confirmed:

- 706 automated tests: 534 frontend unit, 153 studio-spec unit and 19 Chromium
  regression/UX tests. These are separate from the 10 accepted real-backend
  scenarios; browser tests use mocked HTTP persistence.
- `git merge-tree --write-tree HEAD origin/main` succeeded after the UX commit,
  verifying conflict-free integration with release `0.31.0` (`1bc1bb3`) without
  merging, rebasing or changing the checked-out branch. The release commit only
  changes version metadata/changelog; the feature does not touch those files.
- The 25 delivery files were reviewed for private keys, literal access tokens,
  local credential values and generated artifact filenames, with no findings.
  Test fixtures are synthetic and intentional. The published measurement report
  contains no credentials or connection strings. Environment files, private
  `state.json`, raw logs/traces, database contents, screenshots and downloads are
  excluded. Validation scripts read local configuration at execution time.
- All three new validation scripts pass `node --check`. The normal pre-commit
  ESLint hook passed for the 14 staged TypeScript/HTML frontend files.
- The existing whole-template Prettier defect remains documented, without an
  unrelated reformat. No linter, hash/cache/deduplication/job/worker behavior was
  changed. The two P0 scopes are approved but deferred; save coalescing remains
  an unimplemented proposal.

The user authorized a normal push to `feature/modeling-improvements` and an
update of PR #178. Published commit `093ea51` is retained unchanged; no force push,
merge or release is part of this delivery. Earlier uncommitted-state statements
in this report describe the corresponding review checkpoints.
