# Modeling reusable schema compatibility

Date: 2026-12-09. Branch: `fix/modeling-schema-compatibility`.
Integration baseline: `origin/main` at `1ca07ea`, release 0.32.1.

## Investigation before production changes

Reviewed the Modeling audit, data-integrity/P0 preservation report and ticket,
architecture consolidation report, and current session/save implementation.
The original five new domain cases were run before implementation and all failed.
The exact supplied OpenAPI 3.0.2 contract also failed the new Chromium test:
`User` was visible but `Email` was missing from Models.

The specification permits primitive Schema Objects and open-ended custom formats;
`format: test` is not a validity error. See the normative
[OAS 3.0.2 data types](https://spec.openapis.org/oas/v3.0.2.html#data-types) and
[primitive schema example](https://spec.openapis.org/oas/v3.0.2.html#primitive-sample).
The implementation did not consult a format whitelist when excluding `Email`.
Root primitives failed even without a format or with a standard format.

### Exact cause and pipeline

1. Native schemas are hydrated from `components.schemas` (OAS 3) or `definitions`
   (Swagger 2). YAML safety marks protected anchor/alias schemas separately.
2. `reconcileLoadedModelingSchemas` invokes `partitionSchemasForModeling`, excluding
   protected schema names and retaining them as passthrough values.
3. `tryParseModelFromSchema` / `parseModelProjection` accepted objects, arrays and
   compositions. Non-object roots without `properties` returned `null`; root
   `$ref` aliases were rejected earlier as well.
4. `MODELING_MODEL_TYPES` likewise only represented object/array/composition roots.
   Simply removing the parser guard would have been unsafe: the builder's default
   branch emits an object schema, and the fields UI assumes properties/members.
5. Rejected roots populated `passthroughSchemas`. The explorer receives that map
   as `unsupportedSchemas`; `unsupportedSchemaNames()` only returns its keys. The
   warning accurately reflected the old editor capability, not OpenAPI validity.
6. Existing nested fields already preserved custom formats in source provenance,
   but the modal only exposed predefined format options. Parser/builder helpers
   also trimmed format strings. Those limitations needed a separate UI/value fix.

The prior suite even expected root `BinaryBlob: {type: string, format: binary}`
to remain passthrough. It did not cover the supplied Email contract as an editable
reusable root. That obsolete capability expectation is replaced with explicit
primitive support plus a genuinely opaque scoped-schema preservation assertion.

### Previous fixes and verified versions

The P0/architecture implementation is present through ancestor `83ba0f5` (#178),
and the UI fixes through `f1791c8` (#180). The original rejection is verified in
both `v0.32.0` and `v0.32.1`, and also in the parent of the P0 integration commit.
This is a pre-existing representability limitation, not evidence that the linter
or recent custom-format handling regressed.

P0 intentionally prevented destructive rebuilding of unsupported content; it did
not add editors for every valid Schema Object. Preserving `Email` without changing
it therefore satisfied the former integrity guarantee while leaving this editor
capability missing. Historical documentation saying "implemented locally" is not
proof of a deployed release. The actual production deployment commit was not
provided and was not accessed.

Uncommitted Paths work was preserved separately before creating this branch. Its
locally investigated empty-object false positive was not present in the integration
baseline. The narrow parser correction for that same classification inconsistency
is included here with a dedicated preservation test; no Paths feature code is
included in this branch.

## Implementation and architectural decisions

- Extend reusable model types to represent string, integer, number, boolean and
  reference roots explicitly. A scalar/reference uses one existing anonymous
  `ModelingField` schema slot, not a synthetic object property or an object wrapper.
  Arrays keep their existing items representation; objects and compositions retain
  their existing field trees.
- Build scalar/reference roots through the existing field schema builder and
  provenance comparison. Original type, example/default/enum values, format,
  metadata and unknown keywords remain in the native source. No full YAML
  reconstruction or additional persisted schema representation is introduced.
- `updateModelingRootSchema` adapts explicit root edits, retaining model/root-slot
  identity and original comparison provenance. Existing root-description updates
  remain synchronized with the anonymous root slot.
- The existing configuration modal opens from a Schema details action on leaf
  roots. It provides type, description, constraints, enum, example/default and
  format editing. Root slots cannot be renamed/deleted as object properties.
  Model rename and drag handles remain the existing explorer actions.
- Replace the format dropdown with a free-text input and existing standard-format
  suggestions. Imported custom strings remain visible and editable, including on
  booleans. Format parsing/building no longer trims or normalizes the string.
  Boolean enums reuse the existing enum control and retain boolean values.
- Keep root `$ref` aliases as reference leaves; do not recursively expand them.
  Intentional model renames use the existing native reference traversal and update
  `User.email`, alias roots and array item references.
- Root detail callbacks reject changed selection, root identity, type or reference and merge
  their actual patch into the current root. The existing session compare-and-set,
  revision-bound AST, targeted mutation, alias checks, save coalescing, serial
  persistence and stale acknowledgement fencing remain authoritative.
- The new root-detail action lives with existing Modeling actions. The obsolete
  unused page type-update wrapper is replaced; no lint limit is raised. New color
  selectors are local and compact enough for the existing stylesheet budget.

The unsupported warning is retained. It still appears for genuinely opaque test
schemas after editable primitive roots have been added to Models.

## Before and after

| Case                                               | Before                                            | After                                                            |
| -------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| Supplied `Email` string with `format: test`        | Passthrough warning; absent from Models           | Visible/selectable primitive, editable in Schema details         |
| Root integer/number/boolean                        | Passthrough despite valid primitive type          | Explicit reusable primitive model                                |
| Custom format                                      | No matching dropdown option; helpers trim strings | Visible free-text value with suggestions; exact string preserved |
| Primitive enum                                     | Root not editable                                 | Typed enum retained; boolean enum can also be edited             |
| Root schema alias                                  | Passthrough                                       | Reference leaf, editable without expanding its target            |
| Explicit empty object properties                   | False positive                                    | Empty object model with original metadata intact                 |
| Shared YAML anchors/aliases                        | Protected                                         | Protection unchanged                                             |
| Unsupported union/boolean schema/scoped identifier | Preserved                                         | Preservation unchanged                                           |

## Regression and browser coverage

The original reproduction test verifies exact YAML bytes and zero PUTs after
opening Modeling. Additional real Chromium interactions in native panels cover
OAS 3.0.2, 3.0.3 and 3.1.0:

- Root string/custom-format visibility, cancel and unchanged Save.
- Custom format edits without coercing the root type or changing its example.
- An unrelated `User.username` edit preserving Email and other root schemas.
- Primitive model rename updating property, alias and array-item references.
- Actual pointer drag of reusable schemas, with no PUT during the drag.
- Export, Code Editor navigation, saved reload and preserved native model order.
- A boolean custom format and editing `[true, false]` to `[false]` without strings.
- Editing a reusable alias from a string target to an integer target while retaining its description and unrelated references.
- A genuine `not`-only opaque schema still displayed in the preservation warning.

Domain cases cover roots with no format, type-appropriate standard formats and
arbitrary formats; numeric/string/boolean enums; exact custom-format whitespace;
root arrays; typed/source-preserving round trips; root slot/model identity;
metadata/comments and reference updates during native rename. Existing YAML graph,
anchor/alias, unsupported-neighbor and Swagger 2/OAS 3 suites remain active.
Local screenshots were inspected; no screenshots or private backend state are
committed.

## Real isolated save/lint pipeline

Reproduce using the existing opt-in local environment and unmodified worker:

```sh
pnpm --filter @apiora/backend build
node scripts/modeling-review-environment.mjs start
MODELING_SCHEMA_FRONTEND_URL=http://127.0.0.1:4216 \
  node scripts/modeling-schema-compatibility-live.mjs /tmp/apiora-modeling-review-<id>/state.json
node scripts/modeling-review-environment.mjs stop /tmp/apiora-modeling-review-<id>
```

The script rejects nonlocal API/frontend/database URLs. Initial imports and
promotions are settled and excluded from measured deltas. Counts come from HTTP
requests, durable revision rows, lint job rows and existing Spectral trace events,
not from the UI spinner. No production service or contract is accessed.

| OAS version | Open/cancel PUTs | Effective root edits | PUTs | Revisions | Jobs | Spectral runs | Reload PUTs |
| ----------- | ---------------: | -------------------: | ---: | --------: | ---: | ------------: | ----------: |
| 3.0.2       |                0 |                    3 |    2 |         2 |    2 |             2 |           0 |
| 3.0.3       |                0 |                    3 |    2 |         2 |    2 |             2 |           0 |
| 3.1.0       |                0 |                    3 |    2 |         2 |    2 |             2 |           0 |

For each version, two real rapid format edits are coalesced into one durable write
and one Spectral run. A subsequent rename creates one further write/run. All
measured edit jobs succeed. No additional job is created on opening/cancel or
reload. Comment, exact custom value and alias/property references are checked
against the saved contract.

No production linter code, architecture, hashes, cache, deduplication, jobs,
worker scheduling or publication mechanisms are changed. Only the existing local
observational harness is used. Services and their dedicated database/bucket are
removed after validation.

## Remaining boundaries

OpenAPI validity remains distinct from visual representability:

- Boolean Schema Objects (`true`/`false`), type unions, root `$id` scopes,
  unrepresented root shapes and numeric OAS 3.1 exclusive bounds remain opaque.
- Shared YAML anchors/aliases, cycles and graph/resource safety limits remain
  protected. A JSON Schema/OpenAPI `$ref` alias is not a YAML graph alias.
- Existing inline request/response primitive schemas keep their protected source
  representation. The inline endpoint editor's object/array/composition form is
  not expanded here or allowed to coerce primitives into objects. References to
  reusable primitive schemas resolve to a read-only preview and can be opened in
  Models for editing.
- Reference leaves are not recursively expanded or newly resolved over the
  network; relative/external reference editing retains the existing picker limits.
- Standard-format suggestions do not validate or reinterpret a custom format.
  Format-specific validation semantics still belong to the unchanged linter.
- Native AST serialization may normalize formatting on an effective edit;
  untouched schema semantics, comments and node ordering remain protected.
- Angular initial/style budgets remain tight; no budget is raised.

## Files changed

- `packages/studio-spec/src/modeling-types.ts`: reusable root type/slot representation.
- `packages/studio-spec/src/modeling-form.ts`: leaf-root predicate.
- `packages/studio-spec/src/modeling-schema-parse.ts`: safe primitive/reference and empty-object classification, exact formats, shared anonymous-schema parsing.
- `packages/studio-spec/src/modeling-schema-build.ts`: primitive/reference output and exact custom formats.
- `packages/studio-spec/src/modeling-root-schema.ts`: root edit adapter.
- `packages/studio-spec/src/modeling.ts`: operation re-export.
- `packages/studio-spec/src/modeling-endpoint-schema.ts`: explicit preservation boundary for the existing inline endpoint editor.
- `packages/studio-spec/src/modeling-root-schema.spec.ts`: new compatibility/round-trip/rename tests.
- `packages/studio-spec/src/modeling.spec.ts`: genuinely unsupported preservation fixture.
- `apps/frontend/src/app/features/projects/components/modeling-field-detail-modal/modeling-field-detail-modal.component.html` and `.ts`: free-text formats and typed boolean enum access.
- `apps/frontend/src/app/features/projects/components/modeling-type-menu/modeling-type-menu.data.ts`: reusable primitive type choices.
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-actions.util.ts`: guarded root modal action.
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-models.util.ts`: root type/metadata edit integration.
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-view.util.ts`: derived leaf-root visibility.
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling.constants.ts`, `project-modeling.page.html`, `.scss` and `.ts`: existing page bindings and scalar colors.
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-reconcile.util.spec.ts`: supported primitive versus scoped opaque regression.
- `apps/frontend/src/app/features/projects/pages/project-modeling/project-modeling-root-details.spec.ts`: draft/no-op behavior and concurrent selection, type, reference and metadata safety.
- `apps/frontend/e2e/modeling-schema-compatibility.spec.ts`: original reproduction and three versioned UI workflows.
- `scripts/modeling-schema-compatibility-live.mjs`: repeatable isolated backend/worker validation.
- This report.

## Final validation results

| Check                                               | Result                                                          |
| --------------------------------------------------- | --------------------------------------------------------------- |
| Frontend unit tests                                 | 573 passed, 0 failed/skipped                                    |
| Studio-spec unit tests                              | 194 passed, 0 failed/skipped                                    |
| Full Chromium regression suite                      | 75 passed, 0 failed, 2 environment-gated skips                  |
| Real isolated backend workflows                     | 3 versions passed; 6 PUTs/revisions/jobs/Spectral runs in total |
| Frontend lint                                       | Passed with four pre-existing warnings                          |
| New browser-spec ESLint                             | Passed                                                          |
| App/unit/E2E TypeScript checks                      | Passed                                                          |
| Studio-spec typecheck and ESM/CJS/declaration build | Passed                                                          |
| Frontend production build                           | Passed with unchanged budgets                                   |
| Formatting and `git diff --check`                   | Passed                                                          |

Main suites: **842 passed, 0 failed, 2 skipped**. The pre-existing small/large
diagnostics-volume browser tests require their separate isolated
`BENCHMARK_SESSIONS` inputs; those sessions were not provisioned for this ticket.
Backend workflows and targeted replays are reported separately, not counted twice.

Five final frontend cases additionally verify that no-op/canceled drafts do not
save, metadata changed concurrently is retained, and concurrent selection/type/
reference changes refuse a stale root draft. The complete frontend unit suite was
rerun after adding the reference guard; the four positive browser workflows were
also replayed. The earlier full browser run already covers all existing graph,
YAML alias, unsupported preservation, drag-and-drop and native lifecycle cases.

Initial Angular bundle: **1,195,190 bytes**, leaving **4,810 bytes** below the
unchanged 1,200,000-byte error budget. The Modeling stylesheet is approximately
23.91kB against its unchanged 24kB error limit, leaving only about 90 bytes.
Existing warning thresholds and CommonJS warnings remain exceeded. Initial local
lint/style checks caught the new page bindings exceeding the existing 800-line
limit and verbose new selectors exceeding the style limit by 30 bytes. Root
orchestration stays in the existing action/view helpers, the unused type wrapper
is replaced, and only the newly added selectors were shortened. Final checks pass;
no unrelated reformatting, rule disabling or budget change was used.

### Reproduce automated checks

```sh
pnpm --filter @apiora/studio-spec build
pnpm --filter @apiora/studio-spec test
pnpm --filter @apiora/studio-spec typecheck
pnpm --filter @apiora/frontend test --watch=false
pnpm --filter @apiora/frontend lint
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.app.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.spec.json
pnpm --filter @apiora/frontend exec tsc --noEmit -p tsconfig.e2e.json
pnpm --filter @apiora/frontend exec playwright test
pnpm --filter @apiora/frontend exec ng build
```

The fix is delivered as a local Conventional Commit. No push, merge or release
is authorized or performed. Existing Paths work remains preserved separately.
