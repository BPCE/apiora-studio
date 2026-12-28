# M1.2b experimental transport qualification

Baseline `e19901c0a69c2f5d4a84bee69c4c83f6a329403e`, branch `feature/collaboration-secure-transport`. The [architecture decision](../architecture/06-realtime-collaboration.md) selects committed snapshot recovery. Production collaboration remains disabled.

## Reproduction and ownership

Use the disposable [functional environment](functional-regression.md). Build the backend and worker first. Run the existing coordination probe separately, then run the transport probe on an isolated environment. Never share review state or service logs.

```sh
node --test scripts/collaboration-transport.spec.mjs scripts/collaboration-epoch.spec.mjs
node scripts/revision-coordination-live.mjs "$APIORA_REVIEW_STATE"
node scripts/revision-coordination-live.mjs "$APIORA_REVIEW_STATE" transport
node --expose-gc --max-old-space-size=640 scripts/revision-coordination-live.mjs "$APIORA_REVIEW_STATE" hardening
```

- The root manifest and lock declare exactly `ws` 8.23.4 for development. The lock changes test-tool peer snapshots. Package records and the 1,694 distinct production name/version pairs in the recursive dependency inventory match main. MIT is allowed by the repository policy. The registry audit reported zero known findings.
- The opt-in branch of `revision-coordination-live.mjs` uses the compiled token service, workspace adapter, existing conditional REST port, actual worker and one shared Yjs library resolution. The port uses the review login for each workspace. This is a shared-workspace experiment without individual membership revocation.
- `collaboration-transport.mjs` owns the loopback listener, per-room queue, observations, timers and shutdown. `collaboration-transport-live.mjs` owns independent replica documents and service assertions. `collaboration-transport.spec.mjs` checks framing and deadlines separately.
- `document.ts` adds an opt-in metadata check to staged reconciliation. `revision-coordinator.ts` accepts a server-created splice replica without storing another participant's refusal on the shared room or eagerly requesting a projection. Existing entry points are unchanged.

## Protocol v1

The hardening probe requires a local OpenSSL executable and generates a one-day CA and an IP-bound server certificate in a temporary directory. It removes the files immediately after loading them. Trust is scoped to the test clients. No global trust-store change, insecure certificate override or proxy change is needed.

The only upgrade path is `/review/v1`. Pin the configured review origin. Reject query strings, cookies and authorization headers. Disable compression. Require an authenticated first text frame within 2.5 seconds and validate workspace role, subject and expiry. Reject unknown versions, extra fields, malformed JSON, binary frames and invalid state transitions. Recheck scoped project access and active workspace before join, mutation, delivery and deferred persistence. Expiry closes idle sockets. Origin checks alone cannot authenticate a non-browser client. Plain loopback transport provides no network confidentiality. Use WSS for the secure probe. Production TLS termination and proxy configuration remain M1.5 decisions.

1. `auth` carries a JWT in the body. `authenticated` grants no room access. A single `join` names a project, previous epoch, sequence, vector and pending operation key. The key binds the UUID to a SHA-256 digest of the original epoch, observation token, splice coordinates and insertion. Only a matching key retained in that epoch can confirm a lost acceptance. The server derives the workspace and serializes initialization by workspace and project.
2. `joined` or `reset` carries a server-owned epoch, accepted sequence, committed revision and ETag, a connection-bound observation token, vector and base64 Yjs state. A delta requires a matching previous sequence and vector. A full synchronization uses a fresh client document.
3. `edit` carries an epoch, token, UUID and one UTF-16 splice (offset, removal count and insertion). Only the server creates update clocks. It forks the exact observed state and stages reconciliation before publishing. A second edit may use the immediately previous observation on another connection if changes are disjoint on separate lines and the actual merge equals the expected text. Same-line conflicts, stale tokens, embedded objects, raw histories and structured commands cannot enter through this protocol. A refused edit closes its connection. A new observation requires explicit resubmission. Never auto-replay the retained draft.
4. **Local** means client-only text. **Accepted** means the server validated the splice and replied `accepted`. Peers receive `update`. **Synchronized** means a client applied the authoritative state, including deletions, and verified the expected sequence and source. **Saved** requires a verified coordinator acknowledgement or an already clean durable source. Save messages identify a capture sequence independently of subsequent edits. An invalid document remains volatile. An uncertain reply can report a verified historical revision. A separate verification read can resolve it without another PUT.
5. The first accepted edit schedules a 1.5 second coalescing window. Explicit `flush` invokes the same coordinator. A conditional write or a rejoin reveals an external change. A stale epoch cannot overwrite a newer revision. There is no cross-process invalidation channel. A `leave` ends one connection.

## Reconnection

```mermaid
sequenceDiagram
    participant C as Surviving client
    participant R as Room owner
    participant S as Revision service
    C->>R: Authenticate and join with last observation and pending ID
    R->>S: Check scoped access and durable head
    alt Same epoch
        R-->>C: Missing delta or full state and accepted ID if known
        C->>C: Compare retained draft and accepted source
    else Obsolete or restarted owner
        S-->>R: Latest committed snapshot
        R-->>C: Fresh epoch and full state
        C->>C: Retain alternatives for explicit reconciliation
    end
```

The test client bounds connection-refused retries to three attempts with jittered exponential delay. No automatic replay follows an authorization failure. Client drafts, accepted IDs, uncertain captures and historical receipts are process-local. Graceful shutdown returns room state to the harness. A simultaneous server and client loss destroys unsaved content. The crash probe also kills and replaces the separate listener process after a confirmed save and again before persisting a subsequent edit. The service processes and client replica survive both exits.

## Resource envelope

These are experimental guardrails, not recommended production quotas. Limit HTTP connections to 32, upgraded sockets to 24, upgrades to 48 per second, rooms to six and participants per room to eight. Cap inbound messages at 64 KiB, 16 fragments and 64 buffered chunks. Permit one in-flight request per socket, 32 messages per second, 12 queued operations per room, 16,384 inserted units per splice, two retained observations and 512 accepted operations per epoch. Keep the existing 20,000-line and 500,000-unit ceilings including private blocks. Reject outgoing delivery over three million buffered bytes. Sweep idle clients and clean rooms after 30 seconds. Dirty rooms consume capacity until resolved or their earliest contributor authorization expires. Never compact an active epoch. The partial-data watchdog reads the pinned receiver state after uncompressed input, tracking incomplete data even when a chunk also completes a message. The sweep checks every 250 ms and a final check precedes decoding. Requalify the receiver integration on any library upgrade. It cannot interrupt synchronous decoding.

### Expired contributor recovery

Previously a peer could edit after the earliest contributor deadline, but every flush returned `expired`. Reauthentication inherited the same blocked epoch. This reproduced in one room and across all six slots.

The owner checks the earliest deadline before dispatch and after persistence returns. Expiry retires the epoch, cancels its timer, releases replicas and removes the room before notifying authorized peers. An idle sweep checks every second. Queued work must settle first. A dispatched write may still commit. An `expired` event can carry an uncertain request identifier or a verified historical receipt for that epoch. Neither acknowledges the current draft.

Keep the last synchronized source and pending local alternatives on the client. Reauthenticate, read the current durable head in a fresh epoch, compare exact text and explicitly submit any reconciled edit under a new observation. Never replay a stale intention or substitute a peer's authorization. Revoked workspaces cannot rejoin. Without a surviving copy, volatile edits can be lost. Only the durable head is recoverable after retirement. This experiment provides no durable draft store or guarantee against a stalled persistence call.

## Historical measurements before hardening

One local run with synthetic comment-padded contracts, ten sequential appends per group. Each row gives the lower middle sample and maximum in milliseconds. Decode covers JSON conversion. Admission includes staging and retaining the result. Broadcast includes scoped authorization and enqueueing sends, excluding network receipt. Throughput includes client application and checks. Projection is a separate ten-sample fresh-replica probe per size. Sizes are encoded state bytes before and after the edits. RSS includes the runner and clients.

| Lines | Clients | Join ms | Decode        | Admission     | Broadcast     | Projection      | Edits/s | Bytes               | RSS MiB |
| ----- | ------- | ------- | ------------- | ------------- | ------------- | --------------- | ------- | ------------------- | ------- |
| 1000  | 1       | 12.55   | 0.002 / 0.003 | 0.37 / 0.451  | 1.184 / 1.465 | 0.982 / 1.639   | 337.7   | 12045.0 / 12206.0   | 221.4   |
| 1000  | 2       | 17.48   | 0.001 / 0.002 | 0.389 / 0.453 | 1.597 / 1.818 | 0.982 / 1.639   | 298.1   | 12045.0 / 12200.0   | 224.7   |
| 1000  | 4       | 34.93   | 0.001 / 0.008 | 0.333 / 0.377 | 1.938 / 7.224 | 0.982 / 1.639   | 235.5   | 12045.0 / 12204.0   | 231.2   |
| 3000  | 1       | 16.25   | 0.002 / 0.002 | 0.494 / 0.583 | 1.395 / 3.904 | 3.3 / 4.106     | 266.7   | 36046.0 / 36207.0   | 289.1   |
| 3000  | 2       | 21.76   | 0.002 / 0.004 | 0.477 / 0.554 | 1.47 / 2.457  | 3.3 / 4.106     | 286.9   | 36046.0 / 36208.0   | 290.5   |
| 3000  | 4       | 31.42   | 0.002 / 0.002 | 0.481 / 0.539 | 1.931 / 2.864 | 3.3 / 4.106     | 246.2   | 36046.0 / 36206.0   | 291.9   |
| 10000 | 1       | 29.03   | 0.002 / 0.002 | 0.916 / 1.054 | 1.478 / 2.616 | 9.728 / 10.538  | 235.4   | 120046.0 / 120206.0 | 295.9   |
| 10000 | 2       | 30.39   | 0.002 / 0.002 | 0.888 / 1.025 | 1.764 / 2.442 | 9.728 / 10.538  | 231.6   | 120046.0 / 120206.0 | 297.2   |
| 10000 | 4       | 41.82   | 0.002 / 0.003 | 0.864 / 0.935 | 1.776 / 2.565 | 9.728 / 10.538  | 243.1   | 120046.0 / 120208.0 | 306.5   |
| 20000 | 1       | 47.16   | 0.002 / 0.003 | 1.656 / 1.919 | 2.407 / 3.367 | 18.829 / 19.114 | 141.7   | 240046.0 / 240208.0 | 356.5   |
| 20000 | 2       | 63.52   | 0.002 / 0.003 | 1.892 / 2.113 | 1.979 / 2.383 | 18.829 / 19.114 | 169.3   | 240046.0 / 240206.0 | 393.4   |
| 20000 | 4       | 72.58   | 0.001 / 0.003 | 1.778 / 1.926 | 1.768 / 3.422 | 18.829 / 19.114 | 189.6   | 240046.0 / 240208.0 | 419.3   |

Across 28 connections, authentication including local upgrade took 0.67–1.24 ms. One same-epoch incremental recovery after a lost acceptance took 8.59 ms. The serial benchmark observed one outstanding room task. Do not extrapolate its throughput to simultaneous writers. A prior four-client run reached 43.85 ms on one 20,000-line broadcast. No eight-client headroom claim follows.

The pressure probe reached the per-connection rate limit, paused a reader and replaced a 16,000-unit comment in an invalid draft 160 times. The paused connection closed and the active replica preserved each exact replacement. Elapsed time was 8.73 s with paced sends. Event-loop delay p95 was 12.46 ms. The final 16,112-unit source encoded to 52,252 bytes. Process RSS was 411,729,920 bytes. This is neither retained heap after GC nor a bound on all workloads. The test did not attribute the exact socket close cause.

The fast path stages the complete text without full YAML projection. Private-key markers or backslashes conservatively trigger before/after projection and alias checks. These documents can refuse temporarily invalid edits. Ordinary text admits invalid intermediate YAML and refuses persistence until repair. The comment fixture does not establish a safe per-keystroke budget for schema-heavy or metadata-heavy contracts. Preserve the earlier approximately 57 ms full projection concern for future editor review.

## Historical disabled application comparison

Node 24.15.0, pnpm 11.24.0, same local machine and services, separate workspaces, deterministic sources with equal full hashes. Pairs are main / candidate in milliseconds except counts and sampled heap. One observation per build and size plus a second 20,000-line pair after other browser work. Each edit produced exactly one job and one execution. The first pair overlapped other qualification work.

| Lines | Source SHA-256 prefix | Cold          | Hydration     | Warm          | Edit          | Edit blocking | Save          | Publication after save | Requests | Heap MiB      |
| ----- | --------------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ------------- | ---------------------- | -------- | ------------- |
| 1000  | 36e8f4372c8a          | 282.7 / 275.5 | 190.9 / 191.6 | 159.8 / 180.5 | 64.3 / 64.8   | 0 / 0         | 732.5 / 699.5 | 1779.9 / 1472.3        | 25 / 25  | 30.8 / 23.1   |
| 3000  | 63f19e807fd5          | 326.1 / 365.7 | 271.5 / 293.4 | 264.7 / 268.2 | 81.2 / 79.5   | 0 / 0         | 733.3 / 750.1 | 1772.3 / 1790          | 25 / 25  | 58.8 / 58.8   |
| 10000 | ae017f1c6092          | 669.1 / 693.7 | 813.6 / 839.1 | 541 / 577     | 131.3 / 130.9 | 18 / 20       | 835.9 / 832.3 | 1871.5 / 2121.1        | 25 / 26  | 119.2 / 119.2 |
| 20000 | 411b627b212b          | 753.8 / 964.4 | 897.3 / 891.5 | 627.7 / 609.1 | 148.3 / 147.9 | 33 / 32       | 888.7 / 886.6 | 1927.2 / 2186.7        | 25 / 26  | 111.6 / 111.6 |
| 20000 | 411b627b212b          | 724.9 / 748.6 | 663.3 / 873   | 599.8 / 598.9 | 130.4 / 130.9 | 31 / 30       | 869.8 / 882.1 | 1916.4 / 1666.9        | 25 / 25  | 111.5 / 114.8 |

The cold-open difference at 20,000 lines fell from 210.6 ms to 23.7 ms. Publication timing changed direction. Hydration varied materially. These small samples cannot establish statistical equivalence or isolate database transaction latency. Production file hashes matched for 645 browser JS/CSS files, 330 backend JS files, eight worker JS files and two specification library JS/CJS files. No default startup, REST, migration, dependency destination, admission, CSP, lint or browser integration changed.

## Regression record

The original performance observations belong to the implementation published at `3ee65ad4c770e555ab3e40e294a2db1cad937dc1`. The expiry review adds lifecycle coverage. Its implementation digest is `b26bcf84c5f71feb287c73b6f5699204069736a17b517b3b7b53587c7b911be4`. Relative to the baseline, hash the concatenation of sorted changed non-documentation paths, each followed by a zero byte and the raw SHA-256 digest of its contents. This includes the epoch tests.

The first backend E2E run passed 75 of 76 tests. Workspace login returned HTTP 401 during setup of the missing-token import case, before the import assertion. A complete uncached rerun in a fresh container passed all 76 cases. The original login failure remains unexplained.

| Campaign                        | Result                                                                                                                                                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forced builds and quality tasks | 16 builds and 24 lint, type and unit tasks, zero cache hits. Frontend application, spec and E2E and collaboration spec typechecks also passed.                                                                                                     |
| Monorepo                        | 1,440 unit tests including 47 document and 19 coordination tests                                                                                                                                                                                   |
| Script and runner               | 99 including nine epoch tests for initialization, expiry, recovery, receipt ownership and stale replay, zero skips                                                                                                                                 |
| Backend                         | 103 integration including promotion migration and rollback, 76 E2E                                                                                                                                                                                 |
| Worker                          | 38 integration tests including object storage and worker pool                                                                                                                                                                                      |
| Playwright                      | 103 browser cases and nine live security and diagnostic volume cases, one worker and zero retries                                                                                                                                                  |
| Functional                      | 20 gate checks. Three historical bundles verified by manifest and file hash before execution. Four cycles, 13 limits, one exact boundary, two business and 23 interaction checks.                                                                  |
| Boundary                        | Exact 20,000-line import, save, export and reimport with terminal LF. Concurrent combined size overflow and interior line overflow refused.                                                                                                        |
| Live                            | YAML/AST 1, Modeling 26, Paths 9. Independent REST races, lost responses, read-only verification, historical receipts, no-op saves, archival and deletion passed.                                                                                  |
| Transport                       | Three replicas, same-observation simultaneous disjoint writes, identical Billing replacements, duplicate and foreign observations, protected source, invalid YAML, lost acceptance and save, tenant isolation, restart and pressure probes passed. |

Test setup notes. The first mocked browser discovery referenced a volume session file before it existed. The mock group ran separately without that variable and the real group used 1 and 4,508 diagnostics. The initial dense generator used 1,400 aliases and import was refused. The corrected fixture uses 12 aliases and inline equivalent keys elsewhere. No admission check was disabled. The earlier measurements above describe the initial candidate, not the new hardening run.

## Hardening protocol and budgets

The review client permits one submitted operation and up to 15 ordered dependent local operations. Each successor records a stable UUID and predecessor. Keep the known base, working alternative, previous durable ETag, capture identity, acknowledged IDs and pending sequence independently. On reconnect only a confirmed first intention leaves the queue. Later intentions remain local, including when a peer edited while disconnected. Refuse out-of-order wire messages and preserve the original source for manual recovery. A reset carries no old clocks. At four distinct retained alternatives the test client stops and requires export before proceeding. No disk-backed recovery or automatic offline merge is implied.

| Resource            | Aggregate policy in the isolated process                                                                                                                                                                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sockets and ingress | 32 TCP slots, 24 upgraded sockets including unauthenticated clients, 48 upgrade attempts per second. At most 24 assembled 64 KiB envelopes and 24 active request slots. Control, kernel and library buffers are additional.                                                                                            |
| Outgoing traffic    | 3,000,000 bytes per socket and 12 MiB across in-flight application sends, released on send callback. A slow peer cannot block the other send callbacks.                                                                                                                                                                |
| Rooms and promises  | Six reserved rooms, eight participants per room, 24 in total. Serialized owner queue of 12 per room with a shared cap of 24. Return 503 or close with 1013 at capacity. No dirty-room eviction.                                                                                                                        |
| Document structures | One authoritative Y.Doc, two observations and up to two temporary forks per owner. Maximum 512 accepted IDs per epoch. Further edits stop when prior encoded state exceeds 2,000,000 bytes. This is a high-water test, not a byte ceiling on the next encoding. Retain ordinary Yjs GC and do not compact live clocks. |
| Source and recovery | Ten logical source slots per room estimate working text, history, projections, observed and committed heads, capture and receipt references. Shared strings may alias. Reserve two recovery slots per room. ASTs, undo structures and runtime overhead are separate.                                                   |
| Lifecycle           | Unauthenticated deadline, incomplete-data deadline, idle sweep and one coalescing timer per room. On shutdown cancel ingress, settle active work and serialized tails, return recovery state and release histories. The port still assumes eventual service responses.                                                 |

The hardening runner stops on sampled RSS of 1 GiB or heap of 512 MiB. The V8 old-space setting is 640 MiB. These local experiment thresholds do not cap external buffers or impose a hard process RSS guarantee. The six-room ceiling precludes an eight-room stage. Do not extrapolate throughput or tail latency to deployment.

### Framing

The final flat-envelope suite observed 25 JSON-path samples. Median 0.144 ms, nearest-rank p95 0.531 ms and maximum 0.596 ms. Event-loop delay p95 was 11.06 ms. Peak decoder samples reached 14,200,320 heap bytes and 7,197,637 external bytes. The sample includes a full 65,536-byte envelope, 16 fragments and repeated malformed envelopes. The receiver separately rejects over-limit assemblies, invalid UTF-8, binary input and excess fragments. Six authenticated, slowly fragmented sessions closed and the application counters returned to zero. A flat lexical scan rejects nesting before JSON construction. Synchronous work remains non-preemptible. Treat observed times as measurements only.

### Lifetime and retention

Five batches of 20 new listeners and rooms covered clean and dirty state, disconnected clients, interrupted initial reads, in-flight saves, receipts and refused drafts. Each batch used three explicit GC turns in the isolated process. Values below are before / after MiB. The weak probes are cumulative.

| Cycles | Heap          | RSS             | External    | Timers | Weak targets | Reachable |
| ------ | ------------- | --------------- | ----------- | ------ | ------------ | --------- |
| 20     | 23.21 / 23.82 | 108.72 / 122.95 | 4.22 / 4.04 | 2 / 2  | 132          | 0         |
| 40     | 23.79 / 24.12 | 122.95 / 137.12 | 4.04 / 4.04 | 2 / 2  | 264          | 0         |
| 60     | 24.12 / 24.26 | 137.12 / 137.97 | 4.04 / 4.04 | 2 / 2  | 396          | 0         |
| 80     | 24.26 / 24.4  | 137.98 / 138.86 | 4.04 / 4.04 | 2 / 2  | 528          | 0         |
| 100    | 24.39 / 24.48 | 138.86 / 138.52 | 4.04 / 4.05 | 2 / 2  | 660          | 0         |

The probes covered 100 sockets, 100 rooms, 230 Y.Doc instances and 230 undo managers. Every shutdown returned zero registered rooms, observations, socket message listeners, active requests, queue tasks, save timers and outgoing bytes. The two process timers were already present before each batch. This checks tracked owners, not every allocation in the runtime.

Post-GC heap increased by 1.26 MiB from the first pre-batch sample. A separate local inspector pass found direct array edges to three captures and three heads at batch one and eleven of each at batch five. The live runner retains requests and receipts for assertions. No growth in live room or document populations was observed. This does not assign all heap growth to those arrays or prove allocator release. The first auxiliary inspector invocation read an incomplete stream. Waiting for the asynchronous completion callback fixed that measurement. No heap snapshot was stored.

### Local capacity and reconnection

Two participants per room initialized concurrently over WSS, issued five rounds of edits per room and rejoined with fresh replicas. The first two rooms used independent workspaces. Larger stages added the two dense documents and small contracts. Refusing room seven returned 1013. Every active source matched again after reconnect. Times show upper middle / maximum observed ms for each stage. Decode includes control messages. Broadcast includes scoped access checks and waiting for synchronous work in other rooms. Memory is process-wide and includes clients. State bytes sum retained observation encodings, excluding the separate live document.

| Rooms | Clients | Decode        | Fork and splice | Reconcile       | Encode and retain | Delivery          | State bytes | Heap MiB | RSS MiB | External MiB |
| ----- | ------- | ------------- | --------------- | --------------- | ----------------- | ----------------- | ----------- | -------- | ------- | ------------ |
| 1     | 2       | 0.005 / 0.007 | 0.217 / 0.32    | 0.448 / 0.9     | 0.117 / 0.219     | 2.35 / 2.574      | 871         | 39.14    | 132.67  | 5.97         |
| 2     | 4       | 0.002 / 0.005 | 0.138 / 0.19    | 0.374 / 0.441   | 0.114 / 0.16      | 2.231 / 7.644     | 1374        | 50.9     | 144.5   | 6.22         |
| 4     | 8       | 0.002 / 0.009 | 0.77 / 1.114    | 2.864 / 240.671 | 1.309 / 1.718     | 214.534 / 253.632 | 1765151     | 222.99   | 509.84  | 25.33        |
| 6     | 12      | 0.002 / 0.025 | 0.15 / 1.238    | 0.294 / 237.08  | 0.08 / 3.593      | 208.113 / 251.108 | 1766018     | 189.75   | 477.47  | 15.03        |

The separate slow-reader test preserved 160 exact replacements on the active replica in 8.11 s. The paused connection closed, final text length was 16,112 units and state size was 52,255 bytes. Event-loop delay p95 was 11.57 ms. The incremental lost-acceptance recovery sample took 18.20 ms. Client identity is workspace-scoped. The secure probe rejected an untrusted chain, a mismatched hostname, a foreign origin, a missing first message and a cross-workspace join. It exercised expiry during recovery, three pending edits, incompatible reuse of an ID, an intervening remote update, duplicate and reordered submissions, a refused parent and fresh-epoch recovery after an independent REST write. No system trust changes were made.

### Complex YAML

Each deterministic 20,000-line shape contains 800 operations, 1,400 linked schemas plus the anchor schema, local self and mutual references, aliases, mixed line endings, supplementary Unicode, literal and folded descriptions. The second includes 2,000 private fields. Titles are unique for import. Five single-character edits per shape were measured on an isolated owner. Each value is median / maximum ms except the single capture and event-loop maximum. The standalone projection probe deliberately requests a fresh projection. Validation includes conflict detection, staging and any required private metadata projection, excluding the separately timed authoritative Yjs apply. The post-edit column explicitly requests the authoritative projection. Capture is synchronous flush initiation after projection. These diagnostic phases overlap and must not be summed as wire latency.

| Private fields | Final units | Splice        | Admission     | Projection        | Validation        | Apply         | Post-edit projection | Capture | Loop max | Heap before / after MiB |
| -------------- | ----------- | ------------- | ------------- | ----------------- | ----------------- | ------------- | -------------------- | ------- | -------- | ----------------------- |
| 0              | 426372      | 0.093 / 0.103 | 0.834 / 5.192 | 178.215 / 231.940 | 3.156 / 5.011     | 0.049 / 0.093 | 169.570 / 177.949    | 0.786   | 415.76   | 215.05 / 62.35          |
| 2000           | 451269      | 0.115 / 0.201 | 0.887 / 1.054 | 216.141 / 223.692 | 212.153 / 220.122 | 0.037 / 0.056 | 0.002 / 0.005        | 0.774   | 435.95   | 101.04 / 67.33          |

**Mandatory M1.3a acceptance gate.** Median full projection took 178.21 ms without private metadata and 216.14 ms with it. Median collaborative validation took 3.16 ms and 212.15 ms respectively. Values are rounded from the underlying measurements. The earlier approximately 57 ms result is not an upper bound. Future editor integration must demonstrate acceptable responsiveness and preserve all integrity guarantees before considering full protected-document validation on every keystroke.

The unprotected path needs no YAML projection for text admission. Protected source requires an exact semantic comparison. Reusing the verified pre-edit projection and promoting the checked post-edit projection removes duplicate work without allowing stale ASTs. One new protected projection remains expensive. Loop maxima include the deliberate fresh projection and the separate post-edit probe. In the actual four-room path delivery reached 253.63 ms. Do not bind per-keystroke protected edits to an interactive editor without a measured scheduling and validation strategy in M1.3a.

## Decisions for the isolated experiment

| Area                                | Decision                                               | Scope                                                                                                            |
| ----------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Authentication and tenant isolation | GO                                                     | Existing workspace JWT, scoped access and deferred checks                                                        |
| Protocol security                   | GO                                                     | Strict flat frames and server-controlled splices only                                                            |
| Concurrent editing                  | GO                                                     | One prior observation and provably disjoint lines                                                                |
| Multiple pending intentions         | GO                                                     | Exact draft and explicit alternatives. No automatic replay of dependent intents                                  |
| Bounded decoding                    | GO                                                     | Fixed input envelope and observed local processing. No CPU preemption                                            |
| Aggregate resources                 | GO                                                     | Six-room mixed local profile with explicit refusal. No hard RSS claim                                            |
| Memory lifecycle                    | GO                                                     | 100 cycles, tracked owners released                                                                              |
| WSS                                 | GO                                                     | Disposable loopback trust only                                                                                   |
| Complex YAML                        | GO for qualification, NO GO for direct interactive use | Protected validation cost remains material                                                                       |
| Persistence                         | GO                                                     | Existing conditional revisions, verified receipts and surviving client drafts                                    |
| Linter                              | GO                                                     | Existing queue and publication ownership                                                                         |
| Production non-regression           | GO                                                     | Unchanged production dependency inventory and 985 matching JS/CSS files                                          |
| M1.2b                               | GO with limits                                         | Isolated experimentation only                                                                                    |
| Production collaboration            | NO GO                                                  | M1.5 proxy and TLS qualification, client recovery UX, rollover, capacity and interactive performance remain open |
