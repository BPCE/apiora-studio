# Modeling architecture consolidation

Date: 2026-12-07. Branch: `feature/modeling-improvements`.
Baseline: `c8eb766` (the two data-integrity/YAML-safety P0 commits).
This report supersedes the earlier prohibition on save coalescing for the explicitly
expanded scope. Backend lint identity, queueing and publication remain unchanged.

## Phase 1 — integrity foundation

The existing commits `fa5beef` and `c8eb766` remain intact. See
[the P0 report](./modeling-p0-validation.md) for root causes, limitations and the
744 automated/16 real-backend results at that checkpoint. These are historical
results, not a claim that the expanded implementation has already passed them.

## Phase 2 — targeted native mutations

The reusable, framework-independent layer now lives in `@apiora/studio-spec`:
`modeling-yaml-edit`, `modeling-yaml-order`, `modeling-yaml-paths` and
`modeling-yaml-safety`. The package owns patching, native path selection, insertion,
ordering, protected alias paths and deliberate reference updates. Angular owns
session publication, selection, expansion and form signals. Compatibility barrels
only re-export the package implementation; they contain no competing algorithm.

The `yaml` runtime dependency is promoted from the existing frontend dependency,
at the same locked 2.9.0 version, because AST mutation is now a package concern.
There is no new parser/version in the workspace. It remains external in tsup.

The operation audit covers property creation, deletion, rename, type/constraint/
annotation changes, references, arrays, compositions, model insertion/rename/delete
and reorder. Ordinary form projections still provide desired schema values;
only explicitly owned native paths are patched. Full form builders are retained
where other journey pages/import/export still use them. They are not a second
Modeling persistence path. A future direct command projection is not invented here.

Native lifecycle tests cover Swagger 2, OAS 3.0 and 3.1, preserving unsupported
neighbors, comments and schema extensions. Existing frontend/reference/alias and
browser coverage remains applicable. Reordering tests moved to the owning package.

Reproduce the instrumented measurements (including 50,000 lines) with:

```sh
node --expose-gc scripts/benchmark-modeling-architecture.mjs
```

The script bundles the baseline from Git without changing the checkout. It counts
native AST parses and independently measures parsing, a leaf mutation and YAML
serialization; warm edits are consecutive local drafts. Heap values are retained
process heap deltas after optional GC, not total browser RSS. All assertions compare
the final semantic document. Phase-specific results and final limitations follow
as the remaining phases are verified.
