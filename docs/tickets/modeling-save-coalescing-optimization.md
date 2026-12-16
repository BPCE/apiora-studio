# Proposal — Coalesce rapid Modeling saves without weakening lint guarantees

Priority: P2. Status: implemented locally under the explicitly expanded architecture scope (2026-12-07); awaiting final review before push.

See [engineering report](../validation/modeling-architecture-consolidation.md) and its sanitized burst/pipeline evidence. The proposal below records the original motivation; the implemented policy uses a 600 ms quiet window and 2,500 ms maximum scheduling interval with the existing serial PUT queue.

## Measured motivation

The final local review observes ten rapid reorders becoming two accepted spec
PUTs and two lint jobs through the current serial client queue. Both Spectral runs
can execute before one becomes obsolete; publication fencing prevents stale
results from becoming current. Drops currently enqueue immediately. The 600 ms
form debounce applies to ordinary edits, not to this direct enqueue path.

Counts depend on the duration of a request relative to user actions. Two is an
observed count, not a contractual maximum. The queue resolves the latest session
when a queued request begins and skips a payload already acknowledged; it is not
a time-based debounce of drops.

The review also observes a separate creation promotion after a new project is
imported. It can request a job for an already-snapshotted revision. This is a
separate producer from drag/drop and must be attributed separately in benchmarks.

## Proposed scope

Investigate a bounded, shared frontend edit/drop scheduling window, retaining the
existing serialized save protocol. Start with measurements of real interaction
rates and latency. Design the smallest change that reduces intermediate accepted
saves while reliably persisting the latest draft. Track the creation-promotion
observation separately if it requires a backend change.

Do not skip lint because two schemas appear semantically equivalent. YAML order
changes bytes and diagnostic positions; custom Spectral rules may also inspect
order or array indices. The worker cache holds compiled rulesets, not analysis
results. Reusing an old analysis without location/rule-equivalence guarantees
would be an architectural change, outside this proposed frontend scope.

## Acceptance criteria

- [x] No parsing, PUT or lint request is caused by pointer movement, cancellation
      or an unchanged drop.
- [x] A burst ending within the selected window persists the latest draft once,
      unless an earlier request was already accepted and must be resolved.
- [x] Drop + property edit and drop + inverse preserve the final intended state.
- [x] Navigation/unload and save-in-flight behavior remain explicit and safe.
- [x] `If-Match`, retry identity, 412 conflicts and stale-ack fencing are retained.
- [x] The newest diagnostics always correspond to the current YAML positions.
- [x] No change to hashing, result identity, cache, job deduplication, leases,
      workers or publication fencing in this frontend optimization.

## Required validation

Repeat the six real-backend scenarios from the final review at several API
latencies, with slow and fast Spectral runs. Measure UI actions, accepted PUTs,
revisions, job requests, worker dispatches, actual Spectral runs and publications
separately. Include delayed/lost responses, concurrent writers, unload and inverse
moves. Retain raw-byte snapshot identity and verify final diagnostic line/column
positions. Do not select a debounce interval using a single local timing sample.
