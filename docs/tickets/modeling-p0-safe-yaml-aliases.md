# P0 — Safely handle cyclic and shared YAML aliases in Modeling

Status: implemented locally in `feature/modeling-improvements`; awaiting final
review before push. Evidence: [P0 validation](../validation/modeling-p0-validation.md).

## Invariant

A targeted Modeling edit must never silently alter an unrelated part of the
contract, including content the visual editor does not support. A valid input
that cannot be edited safely must be preserved and explicitly refused; it must
not hang, overflow the stack, disappear, or be silently expanded into a different
schema.

## Confirmed problem

The previous audit identified a possible cycle in YAML-to-form conversion. The
cycle is now reproduced: `yaml.parse` creates a cyclic JS object, and the existing
recursive schema parser throws `RangeError: Maximum call stack size exceeded`.

```sh
pnpm --filter @apiora/studio-spec build
node scripts/modeling-p0-repro.mjs cyclic
```

This records the original reproduction. The smoke script now asserts safe refusal
instead of a RangeError; bounded subprocess and browser tests cover the fix.

## Reproduction fixture

```yaml
openapi: 3.1.0
info: { title: Recursive Customer API, version: 1.0.0 }
paths: {}
components:
  schemas:
    Customer: &customer
      type: object
      properties:
        name: { type: string }
        parent: *customer
```

At package level:

1. Parse the YAML with the existing parser.
2. Verify that `Customer.properties.parent === Customer`.
3. Call `tryParseModelFromSchema('Customer', Customer)`.
4. Observe the unbounded recursion and RangeError.

A product import may fail earlier through another loader's own cycle/alias
handling; investigate that path separately. Do not claim that every import
necessarily reaches the same failing function.

Also test a shared but noncyclic anchor:

```yaml
components:
  schemas:
    Address: &address
      type: object
      properties:
        city: { type: string }
    HomeAddress: *address
    WorkAddress: *address
```

Changing a neighboring model must preserve all three schemas and alias meaning.
An edit to an alias target needs a deliberate, documented policy about whether
all aliases reflect the change; the current UI must not silently choose one.

## Important distinctions

- A circular OpenAPI `$ref` is a string reference, not a cyclic JS object. It is
  already rendered as a finite leaf and must remain supported.
- A YAML alias can share an actual node/object identity or create a cycle.
- Reordering an alias before its anchor creates a forward-alias problem. The
  current reorder serializer rejects that move; retain this protection.
- Extremely deep finite schemas and alias expansion attacks are separate cases.
  Do not impose an arbitrary visual depth limit to hide the recursion bug.

## Acceptance criteria

- [x] Supported shared/cyclic alias inputs never cause a stack overflow or hang.
- [x] Unsupported cycles produce an actionable English error/read-only state,
      preserving the contract and issuing no destructive save.
- [x] Every recursive parser, normalizer, builder and reconciliation path has a
      defined cycle policy, using node identity/visited tracking where appropriate.
- [x] Editing a supported neighbor leaves anchored/aliased subtrees unchanged.
- [x] Code Editor, persisted snapshot and export retain their semantics.
- [x] A circular `$ref` remains finite and editable as a reference.
- [x] Reorder cancellation/no-op and invalid anchor moves cause no PUT or lint job.
- [x] No modification to lint hashing, caches, deduplication, jobs or workers.

## Required tests

1. Bounded subprocess tests for self-cycles, mutual cycles, shared acyclic aliases,
   aliases in arrays/compositions, and aliases crossing model boundaries.
2. Unit tests for cycle behavior in parse, normalize, ref reconciliation, build
   and serialization; check identity where the chosen policy requires it.
3. Component tests for finite rendering and an explicit unsupported-input state.
4. Browser import/edit/save/reload/export tests, with no silent replacement or
   alias duplication after a neighboring property change.
5. Regression tests for normal local/external `$ref` handling, forward aliases,
   comments and anchor names/order.
6. Resource-bound tests for repeated aliases and deeply nested finite schemas;
   measure memory and processing cost without introducing a worker prematurely.
7. Real backend tests verifying that refused edits create neither a revision nor
   a lint job, while accepted content follows the existing save/lint protocol.
