# P0 — Preserve unsupported schemas during targeted Modeling edits

Status: implemented locally in `feature/modeling-improvements`; awaiting final
review before push. Evidence: [P0 validation](../validation/modeling-p0-validation.md).

## Invariant

A targeted Modeling edit must never silently alter an unrelated part of the
contract, even if the visual editor cannot represent it. Unsupported content
must remain intact or the edit must be explicitly refused with an actionable
English message. A successful save is never permission to coerce the rest of the
schema into the editor's supported subset.

## Confirmed problem

The existing parser/build path rebuilds editable component schemas. Several
Schema Object forms are only partially represented by `ModelingField`. Editing a
supported neighbor can therefore change or remove an untouched schema.

Confirmed on the current build by:

```sh
pnpm --filter @apiora/studio-spec build
node scripts/modeling-p0-repro.mjs
```

The table below records the original defect. The script now asserts preservation;
the package/component/browser regression suites cover the corrected behavior.

| Untouched input                   | Rebuilt output after editing only a sibling description |
| --------------------------------- | ------------------------------------------------------- |
| `type: [string, null]`            | `type: string`                                          |
| Boolean schema `false`            | Property removed                                        |
| Object inferred from `properties` | `type: string`, properties removed                      |
| `default: null`, `example: null`  | Both omitted                                            |
| Numeric `exclusiveMinimum: 0`     | Bound omitted                                           |

The behavior is observed in `modeling-schema-parse.ts`, `modeling-form.ts` and
`modeling-schema-build.ts`; it is separate from the targeted YAML reorder path.
Do not treat a successful reorder test as proof that ordinary form edits preserve
all unsupported schemas.

## Reproduction through the product

Import this OpenAPI 3.1 contract, open Customer in Modeling, and change only the
`label` description in Field details:

```yaml
openapi: 3.1.0
info: { title: Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer:
      type: object
      properties:
        label:
          type: string
        untouched:
          type: [string, "null"]
          description: Must remain unchanged
          default: null
          example: null
          x-business-classification: optional-label
```

Compare the untouched subtree before/after saving, Code Editor navigation, reload
and export. Repeat with `untouched: false`, an object without an explicit type,
and `{type: number, exclusiveMinimum: 0}`. Keep the fixture version valid: boolean
schemas and numeric exclusive bounds belong to OAS 3.1, not Swagger 2.

## Scope and design constraints

- Identify the actual changed schema path/operation, keeping the existing session
  as the source of truth. Prefer targeted document-node patches or safe opaque
  passthrough for unsupported forms over rebuilding unrelated subtrees.
- Preserve ref siblings, mixed compositions, constraints, annotations, examples,
  nulls, extensions and explicit false values exactly in meaning.
- Define safe editing behavior for unsupported fields. They must not appear as a
  supported string field and then be overwritten by a nearby edit.
- Create/rename/delete must affect only their intended subtree and any explicitly
  defined reference updates. Deleting a supported sibling is not permission to
  drop an unsupported neighbor.
- Preserve revision-aware saves, request identities, conflict handling and
  publication fencing. Do not change lint hashes, caches, jobs or workers.
- Formatting preservation is desirable; semantic preservation is mandatory.
  Changing quote style must not turn a string into null or a number.

## Acceptance criteria

- [x] Opening Modeling without an edit leaves contract semantics unchanged.
- [x] Editing one supported field preserves every untouched unsupported subtree.
- [x] Adding, renaming, deleting or reordering a supported sibling preserves them.
- [x] Unsupported content is opaque/read-only or receives an explicit supported
      editor; no silent coercion is allowed.
- [x] Shared references and mixed composition/object keywords retain their meaning.
- [x] Canonical document, persisted YAML, Code Editor, preview and export agree.
- [x] A stale acknowledgement cannot restore an older schema projection.
- [x] Unsupported destructive operations are refused before any PUT is issued.
- [x] No changes to the linter or its identity/deduplication mechanisms.

## Required tests

1. Unit round-trip fixtures for each confirmed case, including `true`/`false`,
   nullable type unions, inferred objects, null defaults/examples, numeric bounds,
   `const`, `unevaluatedProperties`, `additionalProperties` and unknown `x-*`.
2. A before/after deep semantic comparison of every subtree outside the edited
   path, for create/update/delete/reorder operations.
3. Component tests proving unsupported schemas are never mislabeled as editable
   primitive strings.
4. Browser tests across save, Code Editor, reload and export; use valid Swagger 2,
   OAS 3.0 and OAS 3.1 fixtures as appropriate.
5. Real backend tests for immutable snapshot bytes, stale `If-Match`, retry identity
   and publication/diagnostic alignment after the targeted edit.
6. Large-schema measurements demonstrating no parsing or full reconstruction
   during pointer movement and bounded work after a committed edit.
