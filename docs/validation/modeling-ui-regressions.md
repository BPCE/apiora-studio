# Modeling UI and inline selection validation

Date: 2026-12-08. Branch: `fix/modeling-ui-regressions`.
Functional and visual reference: `9ddfc77`, main release 0.32.0.
Status: prepared for the user's manual acceptance; no commit, push, merge or release.

## Why the earlier validation was insufficient

The earlier 811 passing tests did not establish usable property creation. Most
array scenarios started with already valid array schemas. The first screenshot
matrix imposed tree widths through test CSS and cropped the tree rather than
showing the actual Explorer/editor/Swagger layout. The relaxed geometry assertion
allowed controls to wrap but did not check a comfortable input width, normal-mode
labels or trailing action alignment. Those results are superseded by this review.

The review compared the complete uncommitted diff against main and found no branch
commits above the reference. Existing local changes were retained; no reset was used.
Main was also run in a detached worktree for full-application empty-model/property
screenshots. No user reference image files were attached to the targeted prompt;
this report does not claim a comparison against images that were unavailable.

## Root causes and minimal corrections

### Property names and row layout

The rejected implementation computed the input width from `max(3, name.length + 1)`
characters, with a 3ch minimum. Chromium measured **19.8px** for a newly created
empty property at a 1536×864 viewport, clipping `(empty)`. It also removed the
trailing spacer, collecting every control on the left. The existing 32rem compact
rule hid Req/ReadOnly text even in an otherwise usable normal editor panel.

Editable inputs now have a stable **12ch minimum (about 79px)** and grow with the
name, within available space. Read-only text keeps its separate compact rule.
The width does not switch on focus: testing a focus-dependent minimum exposed a
moving click target when focus moved between a name and a type/details button.
The constant editable minimum prevents that failure without adding editing state
or replacing input elements. Slow typing, autosave, focus and cursor position are
explicitly exercised.

Two simple flex groups restore the intended layout: drag/caret/name/type/details
on the left, Required/ReadOnly/delete on the right. The left group grows and the
right group uses an automatic left margin. Names and types remain together;
actions align at the trailing edge across different types. The existing compact
label rule is restricted to panels below 24rem: 300px is compact while 450/600/900px
show both labels. No viewport-only compact mode, new layout subsystem or hidden
actions are introduced. Exceptionally constrained rows may still wrap as groups;
normal tested panels must satisfy strict horizontal non-overlap assertions.

### Creating and editing array items

Before correction, the explicit array details → items section → model dropdown
route did work from an empty UI-created model. This review therefore does not
claim a reproducible engine-level failure for that exact route. However, hiding
the simple `items` row also removed the direct item type/ref interaction; clicking
the visible array type still offered replacement of the parent property type.
The newly introduced model dropdown duplicated the existing project picker.

The intermediate correction routed array clicks through the items section of the
configuration modal. The subsequent inline-selection request supersedes that
interaction while retaining the accepted layout and metadata configuration.

### Inline type and reference selection follow-up

- Types are rendered as independently focusable segments. `array` and brackets
  use the existing blue array class; primitive/object keywords retain their existing
  colors; model names reuse the turquoise reference class. Recursive arrays carry
  the same structural depth into both display and selection.
- Clicking `array` opens the existing type menu for that array itself. Clicking a
  primitive/object/composition item opens the same menu at the item level. Choosing
  `model` opens the existing searchable/paste-capable reference picker directly.
- Clicking a model name opens that picker immediately. A small adjacent type-menu
  affordance preserves replacement of a reference with a different schema type,
  both for standalone references and nested items. Info remains a separate action.
- Changing an existing reference emits **only `{ schemaRef }` at the chosen field
  path**. It does not replace array children or construct a replacement array.
  Native Swagger 2 paths are retained; external reference strings remain supported.
- Opening/cancelling selectors and selecting the current reference are no-ops.
  Six new unit cases cover version-specific reference patches, cancelled/same-ref
  choices, stale row positions and preservation of concurrent child annotations.
  Callbacks validate identity/path/type/reference and use the latest target fields.
- Type transitions share one frontend helper between the inline menu and the
  existing configuration draft. This retains the supported transition rules and
  clears an old primitive format when it no longer applies. No second mutation
  mechanism, type catalog or model picker is introduced.
- The metadata modal retains its array/items sections and atomic Save. Its redundant
  `Choose model` button is removed. `$ref` remains available, including imported or
  external values; protected OAS-specific metadata remains protected.
- Segment buttons use native Tab/Enter/Space behavior and descriptive depth-aware
  accessible names. The existing type menu now supports Up/Down/Home/End, focuses
  its first item and restores the trigger on Escape. The existing reference picker
  also restores its inline trigger after cancellation/application.

The accepted name sizing, left/right row groups, spacing, indentation, splitter
limits and responsive breakpoints are unchanged by this follow-up. Styling additions
are confined to the type widget's inline segments, zero-padding buttons and focus
outline using existing colors. The type widget has a group name matching the compact
notation; regression assertions now address that group and its individual controls,
instead of raw whitespace between separate DOM elements.

### Accepted behavior retained

- One array configuration draft and one atomic Save for array/item metadata.
- `array[string]`, `array[Product]`, `array[object]`, `array[array[number]]` notation.
- No redundant simple item rows; objects/compositions keep recursive editing.
- Structural `items` cannot be renamed, reordered, required or independently deleted.
  A business property named `items` retains normal editing and actions.
- Native Swagger 2 schema hydration, presentation-only expansion and modal scrolling.
- Unsupported-schema preservation, safe aliases, native targeted mutations,
  revision-bound AST, atomic session publication, stable identities, coalescing,
  serialized saves and revision fencing.

There is no production diff in the backend/linter, hashing, cache, deduplication,
jobs, workers or publication mechanisms. Dependencies and Angular budgets are unchanged.

## Chromium scenarios and evidence

The new `modeling-creation-review.spec.ts` uses a 1536×864 viewport and the complete
Explorer/editor/Swagger application. Product and AlternateProduct are initial
reference targets; **Catalog and every tested property are created through UI
interactions**. No CSS or service calls create the tested model/property state.
The scenario runs for Swagger 2, OAS3.0 and OAS3.1, covering:

1. Create, select and rename an empty model; add an empty property.
2. Check input width, full placeholder, normal labels, slow long-name typing,
   focus and caret after autosave; rename to `products`.
3. Create an array of strings from the property type menu.
4. Click the primitive item segment, choose model, then pick Product directly;
   assert the exact native array/ref schema and `array[Product]` label.
5. Change the reference to AlternateProduct, then change items to an anonymous
   object and add its `sku` child through the tree.
6. Change to a nested numeric array and verify `array[array[number]]`.
7. Add/edit a business `items` property, Required and ReadOnly, create/delete a
   temporary property, and add boolean/number/integer properties.
8. Reorder actual properties by pointer drag; move both native separators;
   check trailing actions and absence of overlap across the mixed model.
9. Open Code Editor, export and compare native schema content, reload and verify
   that the nested array persists and unrelated reference models are unchanged.

Each creation waits for the **new** empty input and its focus before typing, rather
than racing the previous row. No forced clicks or synthetic DOM-only creation are used.

The existing regression matrix now also uses native pointer resizing. It reaches
actual tree widths of 300/450/600px at 1536×864 and 900px at 1920×864; 900px cannot
coexist with the retained panels/limits at the smaller viewport. Read-only geometry
measurements position the splitters and assert the resulting width within one pixel.
No test assigns component widths or flex rules. Light/dark themes use the actual
theme toggle. Full-application captures replace cropped-tree acceptance evidence.
The existing resized-row test uses real mouse dragging and requires horizontal
non-overlap in normal panels (300px and above). Below that size it explicitly checks
non-overlapping groups, trailing action alignment and a usable long-name input,
instead of accepting arbitrary wrapping as the earlier assertion did.

### Real backend validation

The same three creation scenarios are replayed against a disposable local Nest API,
Postgres database, S3 bucket and unchanged worker using the existing opt-in
`scripts/modeling-review-environment.mjs`. Project import only creates the initial
reference models; Catalog/properties are built in the browser. Browser API routes
forward real authenticated requests/responses to that isolated API; no response
fixtures are used in live mode. Actual project IDs, successful save responses,
reloads and export are exercised. Private state/tokens/logs remain under `/tmp`.
No user project, development workspace, database or credentials are edited.

The ordinary automated browser suite uses the existing mocked API for deterministic
regression coverage. Its visual-only probe still counts zero native AST parses,
zero session writes, zero YAML-builder calls, zero spec PUTs and zero extra Swagger
renders for modal drafts/cancel, expansion and real separator resizing. Backend job
counts are not independently measured by that probe; without a submitted save,
these actions cannot enqueue a save-triggered lint job. No linter optimization is included.

### Screenshots for manual review

All final acceptance views show full application panels. The live screenshots are
synthetic test data; random workspace/project identifiers are not credentials.

| View                                  | Evidence                                                                               |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| Main 0.32.0, empty model              | [Reference](assets/modeling-ui-regressions/reference-main/3.0.3-mock-empty-model.png)  |
| Main 0.32.0, new property             | [Reference](assets/modeling-ui-regressions/reference-main/3.0.3-mock-new-property.png) |
| Rejected empty-input layout           | [Measured regression](assets/modeling-ui-regressions/review/new-property-before.png)   |
| Corrected empty model                 | [Live](assets/modeling-ui-regressions/review/3.0.3-live-empty-model.png)               |
| New property and complete placeholder | [Live](assets/modeling-ui-regressions/review/3.0.3-live-new-property.png)              |
| Long name during editing              | [Live](assets/modeling-ui-regressions/review/3.0.3-live-rename.png)                    |
| Primitive array                       | [Live](assets/modeling-ui-regressions/review/3.0.3-live-primitive-array.png)           |
| Model array                           | [Live](assets/modeling-ui-regressions/review/3.0.3-live-reference-array.png)           |
| Anonymous object and editable child   | [Live](assets/modeling-ui-regressions/review/3.0.3-live-anonymous-object.png)          |
| Nested array                          | [Live](assets/modeling-ui-regressions/review/3.0.3-live-nested-array.png)              |
| Mixed properties and trailing actions | [Live](assets/modeling-ui-regressions/review/3.0.3-live-mixed-properties.png)          |
| Unified modal                         | [Live](assets/modeling-ui-regressions/review/3.0.3-live-unified-modal.png)             |
| Wide native splitter position         | [Live](assets/modeling-ui-regressions/review/3.0.3-live-wide-native-panels.png)        |
| Narrow native splitter position       | [Live](assets/modeling-ui-regressions/review/3.0.3-live-narrow-native-panels.png)      |
| Native 300px/light                    | [Application](assets/modeling-ui-regressions/after/light-native-300.png)               |
| Native 450px/dark                     | [Application](assets/modeling-ui-regressions/after/dark-native-450.png)                |
| Native 600px/light                    | [Application](assets/modeling-ui-regressions/after/light-native-600.png)               |
| Native 900px/dark                     | [Application](assets/modeling-ui-regressions/after/dark-native-900.png)                |

Equivalent live creation captures are retained for 2.0 and 3.1.0. Historical cropped
`before`/initial `after` files are not current acceptance evidence. The final images
are inspected visually in addition to the automated assertions. Manual acceptance
in the user's own application remains outstanding.

## Inline interaction evidence

`modeling-inline-types.spec.ts` replays the inline interactions for Swagger 2,
OpenAPI 3.0 and 3.1 at 1536×864 in the full application. Full native-document
assertions follow each edit, including array constraints/descriptions/extensions,
item reference extensions, standalone references, nested arrays and unrelated models.
It checks parent type replacement, primitive-to-model selection, direct reference
replacement, keyboard selection, OAS-specific composition choices, external `$ref`
paste and metadata editing through Info. The existing creation, recursive object,
drag/drop, resizing, alias and save-queue scenarios remain in the full suite.

For selector opening/cancellation and a same-reference selection, measured counters
remain **0 AST parses, 0 session writes, 0 commits, 0 YAML builds, 0 Swagger renders,
0 PUTs**. A direct reference change produces **1 targeted commit and 1 PUT**,
with the complete expected native document otherwise unchanged. Backend lint code
is untouched; backend job counts are not independently measured by this UI probe.

The current creation scenarios also pass against the isolated real backend for all
three OAS versions, using the new inline routes and verifying reload/export.
New screenshots are inspected in addition to the prior native-panel evidence:

| View                                                            | Screenshot                                                                  |
| --------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Independent blue array / turquoise reference / primitive colors | [Segments](assets/modeling-ui-regressions/inline/3.0.3-segments.png)        |
| Direct existing Model Picker                                    | [Picker](assets/modeling-ui-regressions/inline/3.0.3-model-picker.png)      |
| Applied reference with array metadata retained                  | [Result](assets/modeling-ui-regressions/inline/3.0.3-changed-reference.png) |

Equivalent captures are retained for 2.0 and 3.1.0. The selector controls are
individually keyboard accessible; the info modal is not required for these choices.

## Final checks (including inline selection)

| Check                                        | Result                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Frontend unit tests                          | 568 passed, no failures or skips (94 files)                                                  |
| studio-spec tests                            | 185 passed, no failures or skips (21 files)                                                  |
| Full Chromium suite                          | 70 passed, 0 failed, 2 environment-gated skips (72 scenarios, 3.5 minutes)                   |
| Real backend Chromium creation scenarios     | 3 passed: Swagger 2, OAS3.0, OAS3.1                                                          |
| Frontend lint                                | Passed, four existing accessibility warnings                                                 |
| Browser test ESLint                          | Passed                                                                                       |
| Frontend application/unit/browser TypeScript | Passed                                                                                       |
| studio-spec lint and TypeScript              | Passed                                                                                       |
| studio-spec ESM/CJS/declaration build        | Passed                                                                                       |
| Frontend production build                    | Passed; initial 1,195,190 bytes, 4,810 bytes below the unchanged 1,200,000-byte error budget |
| Backend build for isolated validation        | Passed                                                                                       |
| Changed-file formatting and whitespace       | Passed for all changed text files; git diff --check passed                                   |

The existing warnings concern the untouched parameter-editor/ref-picker templates,
the 900kB initial warning threshold, the 23.53kB Modeling page stylesheet (under
its unchanged 24kB error threshold), and existing CommonJS dependencies. No rules
or budgets were disabled. The modal template's earlier full-file Prettier defect
is resolved within the template already edited for this UI ticket.

The full workspace backend/worker test suites were not rerun: their production
code is unchanged. The backend build and the three live UI scenarios provide the
additional actual persistence check requested here. The optional diagnostics-volume
browser tests require separate `BENCHMARK_SESSIONS` datasets; the UI test environment
does not seed those diagnostics-volume datasets.

The unchanged large-contract browser benchmark passes with one PUT and one Swagger
render per committed reorder. Latest local handler measurements (one observation,
not a statistical comparison):

| YAML lines | Handler ms | PUTs | Swagger renders |
| ---------- | ---------- | ---- | --------------- |
| 1,001      | 28.6       | 1    | 1               |
| 3,001      | 46.0       | 1    | 1               |
| 10,001     | 138.6      | 1    | 1               |
| 20,001     | 287.2      | 1    | 1               |
| 50,001     | 1,040.4    | 1    | 1               |

Affected deterministic suites total **823 passed, 0 failed, 2 skipped**: 753 unit
and 70 browser tests. The three additional real-backend executions also pass.
The two skipped scenarios are the existing small/large diagnostics-volume tests,
which require their own seeded `BENCHMARK_SESSIONS`, not the UI test projects.
All 47 final full-application images (33 live creation stages, 12 native panel/modal
views, 2 main reference views) were inspected, with detailed inspection of input,
row alignment and modal examples. The final focusability attribute on the keyboard menu was additionally checked
with all three inline Chromium cases, lint and the production build. The earlier failed development runs are not
counted as successful final validation; the complete suite was rerun after the
last test correction.

```sh
pnpm --filter @apiora/frontend test --watch=false
pnpm --filter @apiora/studio-spec test
pnpm --filter @apiora/frontend exec playwright test
pnpm --filter @apiora/frontend lint
pnpm --filter @apiora/frontend exec eslint e2e/modeling-inline-types.spec.ts e2e/fixtures/modeling-view-probe.ts e2e/modeling-creation-review.spec.ts e2e/modeling-ui-regressions.spec.ts e2e/modeling-ux.spec.ts e2e/modeling-improvements.spec.ts
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.app.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.spec.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.e2e.json
pnpm --filter @apiora/studio-spec lint
pnpm --filter @apiora/studio-spec typecheck
pnpm --filter @apiora/studio-spec build
pnpm --filter @apiora/frontend build
git diff --check
```

Live reproduction: start the existing isolated environment, then set
`MODELING_UI_REVIEW_STATE=/tmp/apiora-modeling-review-<id>/state.json` and run
`playwright test modeling-creation-review.spec.ts`. The frontend may be an isolated
server using `E2E_BASE_URL=http://127.0.0.1:4214 E2E_SKIP_WEBSERVER=1`.
The state file contains private credentials and must never be committed.
Stop the isolated environment with the script's `stop` command afterwards.

## Limitations

- Manual acceptance is reserved for the user. Automated checks and screenshot
  inspection do not substitute for that decision.
- Exceptionally deep or narrow structures may require grouped wrapping or scrolling.
  The full tested normal panels require visible controls and aligned action groups.
- Unsupported schemas/aliases keep their existing read-only/Code Editor policy;
  OAS3.1 union editing is not added.
- The schema selector is the existing transient reference picker opened from the
  tree; the single configuration modal remains dedicated to metadata and constraints.
- Large synchronous contracts retain their existing latency limitations. Browser
  benchmark observations are not statistical performance guarantees.
- The initial Angular bundle has little headroom under its unchanged 1.20MB limit.
  Existing unrelated warnings are reported with the final checks.

## Delivery inventory

- `apps/frontend/e2e/fixtures/modeling-view-probe.ts`
- `apps/frontend/e2e/modeling-creation-review.spec.ts`
- `apps/frontend/e2e/modeling-improvements.spec.ts`
- `apps/frontend/e2e/modeling-inline-types.spec.ts`
- `apps/frontend/e2e/modeling-ui-regressions.spec.ts`
- `apps/frontend/e2e/modeling-ux.spec.ts`
- `apps/frontend/src/app/features/projects/components/modeling-field-detail-modal/modeling-field-detail-modal.component.html`
- `apps/frontend/src/app/features/projects/components/modeling-field-detail-modal/modeling-field-detail-modal.component.scss`
- `apps/frontend/src/app/features/projects/components/modeling-field-detail-modal/modeling-field-detail-modal.component.ts`
- `apps/frontend/src/app/features/projects/components/modeling-field-detail-modal/modeling-field-detail-modal.service.spec.ts`
- `apps/frontend/src/app/features/projects/components/modeling-field-detail-modal/modeling-field-detail-modal.service.ts`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-field-row.component.html`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-field-row.component.scss`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-field-row.component.ts`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-fields-tree.component.spec.ts`
- `apps/frontend/src/app/features/projects/components/modeling-fields-tree/modeling-fields-tree.component.ts`
- `apps/frontend/src/app/features/projects/components/modeling-schema-ref-picker/modeling-schema-ref-picker.service.ts`
- `apps/frontend/src/app/features/projects/components/modeling-type-menu/modeling-field-type-change.util.ts`
- `apps/frontend/src/app/features/projects/components/modeling-type-menu/modeling-type-menu.component.html`
- `apps/frontend/src/app/features/projects/components/modeling-type-menu/modeling-type-menu.component.ts`
- `apps/frontend/src/app/features/projects/components/modeling-type-menu/modeling-type-menu.service.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-actions.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-persist.util.spec.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-persist.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-session.util.ts`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling.page.html`
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling.page.ts`
- `packages/studio-spec/src/modeling-composition.spec.ts`
- `packages/studio-spec/src/modeling-form.ts`
- `packages/studio-spec/src/modeling.spec.ts`
- `docs/validation/modeling-ui-regressions.md`
- Synthetic screenshots under `docs/validation/assets/modeling-ui-regressions/`, including nine new inline interaction views.

The active branch is unchanged and has no commits beyond `9ddfc77`. There is no
diff in backend/linter production code, lockfiles or Angular budgets. Private
validation state and logs remain under `/tmp`; the isolated backend environment
was stopped and its test database/bucket removed. No commit, push, merge or release
is performed. The user retains final manual acceptance.

## Final visual refinements — 2026-12-09

The accepted selector behavior and global layout remain unchanged. The parent
widget hover no longer applies text decoration; only the hovered segment is
underlined, using `currentColor`. Existing keyboard focus outlines remain.
Reference type chevrons are omitted inside arrays (including nested arrays), while
standalone reference chevrons remain. Array item types can still be changed in
the existing unified modal's items section; direct model-name clicks still open
the existing picker. Anonymous structural rows omit the `items` name/colon and
receive one additional existing indentation step, keeping their object type after
the parent name. Their children, expansion and add action remain unchanged; native
YAML still contains `items`, and business properties named `items` remain editable.

`modeling-visual-refinements.spec.ts` checks light/dark segment hover decoration,
array chevrons, structural geometry, business names and zero AST parses/session
writes/commits/builds/Swagger renders during visual interactions. Full application
captures are stored under `assets/modeling-ui-regressions/final-visual/`.

Validation of the visual-only follow-up: 568 frontend unit tests passed; frontend
lint passed with four existing warnings; app/unit/E2E typechecks and new browser
ESLint passed. The full Chromium run produced 70 passes, 2 environment-gated skips
and one polling timing failure in project-sync (7 summary requests observed where
6 were expected after stopping). Both terminal-failure polling scenarios passed
on immediate isolated replay (2/2). No linter production/test logic was changed.
All Modeling scenarios, including the new visual-only probe, passed.
Eight targeted light/dark screenshots were produced; object hierarchy and isolated
colored underline examples were visually inspected.

Examples: [object hover and indentation](assets/modeling-ui-regressions/final-visual/light-addresses-type.png),
[reference hover without chevron](assets/modeling-ui-regressions/final-visual/dark-products-model.png).

Production build passed: initial 1,195,190 bytes, 4,810 bytes below the unchanged 1,200,000-byte limit. No commit, push, merge or release.

## Consistent inline type selection — 2026-12-09

This follow-up supersedes the reference-click behavior described above: every
editable type segment now opens the existing Type Picker, including standalone
references and references at any array depth. Choosing `model` then opens the
existing Model Picker with the current native reference prefilled. The standalone
reference chevron is removed; no additional control or modal is introduced. No
SCSS, spacing, indentation or color is changed by this follow-up.

The existing native target resolution, stale-target checks, type-transition
helper and targeted save pipeline remain in use. Opening either picker does not
emit a schema patch. Canceling either picker or confirming the current reference
emits no mutation or save. A changed reference emits only a reference patch;
a changed element type targets its own schema slot. Parent array constraints,
annotations and extensions remain unchanged. Info still opens the existing
configuration modal.

Updated browser coverage exercises primitive → model, model → primitive,
model → another model, model → anonymous object, parent type changes, nested
array levels, standalone references, picker cancellation and identical reference
confirmation. Native-document equality assertions cover Swagger 2, OpenAPI 3.0
and OpenAPI 3.1, including preserved parent metadata and unrelated schemas.
Unit tests additionally assert that reference clicks open the Type Picker first,
that the Model Picker is prefilled without emitting a mutation, and that stale
positional targets remain rejected. Browser probes assert zero AST parses,
session writes, commits, preview builds/renders and HTTP spec saves for canceled
or identical selections.

Chromium uses the real Angular application and intercepted API fixtures for this
follow-up; the previously documented real-backend validation was not repeated.
Captures in `assets/modeling-ui-regressions/inline/` include the Type Picker on a
reference, the prefilled Model Picker and the resulting reference for each OAS
version. These are synthetic fixtures without private contract data.

Validation results for this follow-up:

| Check                                      | Result                                        |
| ------------------------------------------ | --------------------------------------------- |
| Frontend unit tests                        | 568 passed, 0 failed                          |
| Studio-spec unit tests                     | 185 passed, 0 failed                          |
| Full Chromium suite                        | 71 passed, 0 failed, 2 skipped                |
| Targeted Chromium replay before full suite | 19 passed                                     |
| Frontend lint                              | Passed; four existing warnings                |
| Updated browser-spec ESLint                | Passed                                        |
| App, unit and E2E TypeScript checks        | Passed                                        |
| Prettier on affected files and report      | Passed                                        |
| Production Angular build                   | Passed with existing budget/CommonJS warnings |
| `git diff --check`                         | Passed                                        |

Total unique tests in these suites: **824 passed, 0 failed, 2 skipped**. The two
volume-diagnostics browser tests require isolated `BENCHMARK_SESSIONS` credentials
and are deliberately skipped without that environment. The targeted 19-test
replay is not counted twice. The initial sandboxed build aborted with SIGABRT;
the same production build completed successfully outside the sandbox.

The initial bundle is **1,195,190 bytes**, leaving **4,810 bytes** below the
unchanged 1,200,000-byte error limit. Its warning threshold and the existing
Modeling stylesheet warning remain exceeded; no budget is changed. Chromium
reference Type Picker and prefilled Model Picker captures were visually inspected.
The branch remains `fix/modeling-ui-regressions`; no backend/linter code or
architecture is changed. No commit, push, merge or release was performed.

## Delivery preparation — 2026-12-09

The final CSS follow-up restores the original vertical guide heights and extends
horizontal guides on draggable rows from 7px to 9px at every nesting depth. Earlier
Chromium glyph measurements leave about 1px of clearance with this width; the
available gap prevents a full 4–6px increase without overlapping the glyph. No
handle position, indentation or other style changes accompany this adjustment.
After this CSS change, all 568 frontend unit tests, app typecheck, Prettier,
frontend lint (four existing warnings) and `git diff --check` passed. The full
Chromium and production-build results above precede this final CSS adjustment.

Delivery was authorized after manual review. Code and regression tests are
committed as `f2df2e0`; validation evidence is delivered separately. `origin/main`
was fetched and remains the branch's original base at `9ddfc77`. No merge or
release is included in this delivery.
