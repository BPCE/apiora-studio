# Modeling unsupported schemas investigation

Date: 2026-12-09. Branch: `feature/paths-reordering`, based on `origin/main`
`1ca07ea` (release 0.32.1).

## Subsequent consolidated fix

The investigation below records the original Paths investigation before the
separate schema compatibility fix. Commit `ebb9fff`, now included on this branch,
also makes primitive roots and reusable references editable, including custom
formats. Scalar and reference classifications below describe the earlier source,
not the delivered behavior. See `modeling-schema-compatibility.md` and
`linter-tab-indicator.md` for the later reproduction and consolidated validation.

## Production evidence and limits

The user confirmed that they do not have access to the affected production
contract. No production service or data was accessed. The deployed commit/version,
affected schema names, native contract, YAML aliases and import/edit history are
unavailable. The local findings below must not be presented as a confirmed cause
of the production message. Matching a deployed version to the local source also
remains unverified.

## Message and hydration chain

`ModelingExplorerComponent.unsupportedSchemaNames()` only returns the keys of its
`unsupportedSchemas` input. It does not classify schemas or inspect a deployment.
`ProjectModelingPage` supplies `passthroughSchemas`, populated by workspace/code
hydration, `extractNativeModelingSchemas`, reconciliation and
`partitionSchemasForModeling` in `@apiora/studio-spec`.

Swagger 2 schemas are read from native `definitions`, rather than the Swagger UI
OAS 3 projection. OAS 3.0/3.1 schemas come from `components.schemas`. The partition
checks graph safety/shared node identity, then attempts a visual model projection.
YAML safety additionally protects anchors and alias locations. A supported root
may contain opaque child fields; these do not automatically make the root appear
in the explorer's unsupported list.

The protection has three distinct outcomes:

- Editable models use a supported visual projection, retaining their original
  schema and unknown annotations for targeted edits.
- Opaque roots remain in `passthroughSchemas` and are preserved for Code Editor.
- Shared YAML nodes, unsafe graphs and opaque child fields have additional edit
  protections. Shared schemas can enter the passthrough list; an unsafe document
  can instead produce the global safety/read-only state before normal hydration.

## Reproduced classification cases

These are synthetic names, not the unknown production schema names.

| Synthetic schema                                                    | Classification / reason                                                                                                                            |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Empty: {type: object, properties: {}}`                             | Confirmed false positive before this change: the parser rejected an otherwise supported object solely because its projected field array was empty. |
| Object without `properties`                                         | Already editable as an empty object, demonstrating the inconsistency.                                                                              |
| `Flag: false`                                                       | Boolean root has no editable model representation. Valid in OAS 3.1; preserved rather than coerced in all imports.                                 |
| `Scalar: {type: string}`                                            | Scalar root is not represented by the model-root editor.                                                                                           |
| `Nullable: {type: [object, 'null']}`                                | Union-typed root without properties has no matching supported root projection. Relevant to OAS 3.1.                                                |
| `Reference: {$ref: ...}`                                            | Root references are deliberately kept opaque.                                                                                                      |
| `Identified: {type: object, $id: ...}`                              | Explicit `$id` root remains opaque to avoid changing identifier/reference scope.                                                                   |
| Shared anchor or alias within a schema                              | Protected to prevent an implicit change-all or alias expansion.                                                                                    |
| Cycles, depth/expansion limits, non-JSON values or unsafe precision | Graph safety refuses visual editing rather than rebuilding the contract.                                                                           |

Objects, arrays and supported compositions can be projected. Child schemas whose
shape is not supported retain their original source and remain protected. This
investigation does not expand support for scalar roots, unions, `$id`, references
or new JSON Schema dialect features.

## Narrow correction and regression proof

Remove the final empty-field rejection in `parseModelProjection`. All earlier
shape, graph and sharing checks remain unchanged. An empty `properties` map can
now yield the same empty object model as an omitted map; its original schema,
description, `additionalProperties` and extension metadata remain intact.

The new regression test was run before the correction and failed because `Empty`
was absent from the editable model list. After the correction it passes and
round-trips the complete schema catalog, while boolean, scalar, union, reference
and `$id` examples remain opaque. Existing graph/alias/integrity tests also pass.
The complete studio-spec suite passes 194 tests.

## Delivery

The empty-object correction and regression are included in the separate schema
compatibility commit `ebb9fff`. The historical Paths investigation is retained
with this consolidation note; the unsupported-schema warning remains in place.
Production diagnosis remains open pending an anonymized native contract, affected
schema names and the deployed release/commit.
