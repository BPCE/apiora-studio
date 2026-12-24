# M1.1 collaborative document core

## Scope and reproducibility

- Branch `feature/realtime-collaboration`, base `593d0d9dbc2af6d1aa6b91dd52159a62db2aed5b` (#329). Original candidate before integrity review, subsequently committed as `5a162f2c5a51060de4efd39c182bda97017730c3`. The timing data and initial gate below refer to that version. The SHA-256 of its executable overlay is `ab6633107646d975779d95ebc89cf4cbb6601452e5b463c8bddd2c0a7e4b05b4`. Reproduce from the root with the command below. Reports are excluded. Compare the overlay with an archive of the base before running tests.
- [M1.0](realtime-collaboration-m10.md) was isolated as a seven-file patch before implementation. Its baseline was #326. The [ADR addendum](../architecture/06-realtime-collaboration.md) records the current boundary.
- Node 24.15.0, pnpm 11.24.0, frozen lockfile. Yjs 13.6.33 matched the stable registry tag and the POC. Only Yjs and the existing contracts workspace link were added to Studio Spec development dependencies. The lockfile adds Yjs, lib0 and isomorphic.js. No transport or runtime export. The experiment lives under `packages/studio-spec/src/collaboration` beside the AST and mutation owners, outside the package barrel. No release change.

```bash
shasum -a 256 packages/studio-spec/package.json packages/studio-spec/src/collaboration/*.ts pnpm-lock.yaml scripts/benchmark-collaboration.mjs | LC_ALL=C sort -k2 | shasum -a 256
pnpm install --frozen-lockfile
pnpm exec turbo run build --force --concurrency=3
pnpm --filter @apiora/studio-spec exec vitest run src/collaboration
node --expose-gc scripts/benchmark-collaboration.mjs
```

Append `--eight` only after verifying headroom on one, two and four participants. The branch does not require the POC worktree.

## Provenance and reuse

The local `poc/yjs-collaboration` tip and original base are `6b951b832fe92e90a463915ebf9b1cca11b92d16`. The overlay is essential. The [M1.0 fingerprint procedure](realtime-collaboration-m10.md#recovery-and-provenance) identified eight modified and 64 untracked files with digest `e78aff39b749e7a487736bc5b2a45b519343808315949addc9bcfb56328dc131`. No historical branch operations or writes were required.

| Historical input                                                                                     | Disposition                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/collaboration/two-document-state.test.mjs`                                                  | Reused the synthetic CRLF Orders fixture verbatim. Check the hidden roots and replacement against the full string.                                                                                                                    |
| `causal-evidence.ts` in the experimental Angular page                                                | Reused the surrogate-safe common-prefix and suffix routine in `source-edits.ts`. Use it for bounded proposals and conflict comparison, never a generic diff on direct keystrokes.                                                     |
| `ace-yjs-binding.ts`                                                                                 | Adapted relative positions, transaction origins and local undo scope without Ace, awareness or a provider.                                                                                                                            |
| `document-state.mjs`, `two-document-state.mjs`, `CAUSAL-PROTOCOL.md` and collaboration browser tests | Comparison and scenario references. Kept the conflict and convergence cases. Excluded independent partitions, append-only journals, development server, simulated auth, query credentials, database checkpoints and session services. |

## Ownership and behavior

Seed a single `Y.Text` once from exact committed source. Each fork applies that binary seed into an empty independent Y.Doc. The room identity includes an epoch and committed revision plus an in-process seed identity. Independently constructed seeds cannot join. The local observation counter changes on visible edits. A deletion can change the source without advancing the Yjs state vector. Neither local clock is a business revision.

Direct edits use UTF-16 splices, refuse broken surrogate boundaries and permit invalid intermediate YAML. A lazy mapping projection uses one parse with source tokens for each requested version and the existing Modeling safety checks. Retain the previous usable projection for display during invalid drafts. Re-enable form planning only after repair. YAML parseability, the OpenAPI shape, resolvable references and user intent remain distinct. A sequence in `paths` or a missing local reference can still parse.

The original split fixture exposed a missing source token on a cloned YAML pair. Derive the visible view before cloning. The original substring lookup accepted a stale Orders title inside a quoted Billing description. The review correction binds the visible projection to the cached snapshot for one replica and observation. It reconstructs offsets from the original YAML tokens, checks the result against the existing source stripper and refuses ambiguous gaps. An old projection remains invalid after undo, even with identical bytes. Structured proposals also check owner identity. Private entry comparisons include explicit indicators, tags, anchors and trailing comments. The conservative adapter declines private aliases, unsafe visibility and private flow roots. This includes some legitimate edits. Raw edits operate on full trusted source. Do not bind the public editor directly to that full text.

### Mutation and conflict findings

- Check the exact observed version, room and base string at the owner. Validate the candidate before one descending Y.Text transaction. Equal line counts allow independent per-line changes. Other proposals use one prefix/suffix-bounded span which may be wide. Retain the complete proposed and current strings on a stale operation. Replan even disjoint stale form edits.
- Schema rename reuses Modeling reference discovery and pointer rewriting with lexical key and scalar ranges. Reject unsupported names, shared aliases and nonliteral spellings. Verify Swagger definitions, recursive references, skipped examples, quoted keys and unrelated content. Paths exercises the existing rename adapter including local `operationRef`. Reordering exercises the current Modeling adapter on a lexically stable input. General serializer output can still change untouched formatting.
- A form planned before a code edit, reference change, property removal, nested edit or reorder cannot overwrite intervening work. Disjoint single-line text changes can merge after staged equality checks. Same-line conflicts return both alternatives. Two separate replacements of Orders with Billing produced **BillingBilling** on raw sync. The final reconciliation check refuses this even though the pre-merge strings match.
- Raw `receive` is a trusted convergence primitive. `preflight` checks admission only. Neither alone is a domain authorization mechanism. The experiment assumes a shared base and serialized structured proposals. Arbitrary binary updates cannot establish semantic independence. A later coordinator must check affected symbols and references even for edits on separate lines.
- Origin-scoped undo and redo preserve unrelated remote changes, including after resync. Future Ace integration should map indices to complete source ranges, use relative selection anchors, suppress echoes, keep one undo owner and revalidate semantic inverses against current references. Undo has no independent authority to bypass admission. Release observers, undo state and the document on teardown.

### Dedicated tests

39 cases. Exact-string checks cover Swagger 2.0, OpenAPI 3.0 and 3.1, BOM, LF and CRLF, emoji, trailing spaces, literal and folded chomping, explicit keys, comments, aliases, recursive references, opaque schema fields, extensions and private roots. The original fixture is retained in the suite.

Two to four independent replicas use seeds 17, 419 and 20261224 with eight edits per participant, shuffled delivery, duplicates, partial deltas and resync. Assertions carry seed, participant count and edit history. Seeds drive operations and delivery. Yjs client identifiers remain independent. Additional cases exercise missing causal prefixes, independent undo, invalid indentation, partial anchors, unclosed flows, duplicate keys and exact repair. No network or durability claim follows.

## Admission and recovery

At 499,999 UTF-16 units, two independent inserts each produce 500,000, yet the merged draft reaches 500,001. CRLF inputs similarly reach 20,001 lines from 19,999. A separate pair checks an astral insertion and a mixed replacement. The existing contracts helper counts the full source including terminal LF and private data.

Preflight stages an update in a fresh fork, checks pending dependencies and limits and applies only the accepted bytes to the owner. Quarantine the rejected sender. Duplicate and dependent submissions remain blocked even after another participant frees space. Preserve the rejected draft for explicit recovery and resume on a fresh fork with the accepted vector. Never broadcast the staged rejection. The WeakSet and object identities apply only inside this experiment. Relayed history, a new process or a forged sender require a separate protocol. Pending dependency detection currently reads version-specific Yjs store fields.

| Phase at the unit limit                  | Wall median [IQR], p95 ms  | CPU median [IQR] ms | Heap delta median |
| ---------------------------------------- | -------------------------- | ------------------- | ----------------: |
| Stage and refuse                         | 0.495 [0.473–0.521], 0.551 | 1.509 [1.403–1.665] |         553,780 B |
| Fork accepted head and retain local text | 0.475 [0.458–0.507], 0.522 | 1.608 [1.508–1.715] |         540,884 B |

Two warm-ups and 20 measurements per phase on a repetitive synthetic source. CPU includes process threads. Heap delta measures allocation pressure before collection. Reset assumes a known rejection and does not itself enforce limits. Neither phase includes I/O, a client download or the cost of retaining many concurrent drafts.

## Performance

Use the four OpenAPI 3.1 model hashes in the [P3 qualification](performance-engineering-final-report.md). The benchmark verifies SHA-256 and admission before use. The adjacent `collaboration-core-m11.csv` records median, quartiles, p95 from 20 samples upward, parse counts and process heap by cell. Node only, on shared hardware. No browser responsiveness or server sizing inference.

|  Lines | Seed / encode ms | Single key / apply delta ms | Multiline / paste ms | Admission ms | Convergence at 1 / 2 / 4 / 8 editors, ms |
| -----: | ---------------: | --------------------------: | -------------------: | -----------: | ---------------------------------------: |
|  1,000 |    0.107 / 0.034 |               0.008 / 0.006 |        0.016 / 0.013 |        0.148 |            0.015 / 0.042 / 0.100 / 0.264 |
|  3,000 |    0.236 / 0.084 |               0.007 / 0.005 |        0.013 / 0.010 |        0.221 |            0.013 / 0.032 / 0.090 / 0.275 |
| 10,000 |    0.706 / 0.261 |               0.009 / 0.006 |        0.054 / 0.012 |        0.479 |            0.014 / 0.035 / 0.087 / 0.264 |
| 20,000 |    1.301 / 0.491 |               0.015 / 0.007 |        0.073 / 0.015 |        0.746 |            0.017 / 0.039 / 0.093 / 0.248 |

First four timing columns use one editor. Two warm-ups then 20 fresh rounds per cell. Each editor inserts one character at a distinct offset. Convergence includes owner application and redistribution to all peers. The 64,003-unit paste and multiline replacement are checked against direct string operations. Admission is timed separately. Raw transactions and delivery triggered zero YAML parses. First runs through four participants completed with sampled heap below 256 MiB and exact convergence before extending to eight.

|  Lines | Warm title proposal plain → shared, ms | Multi-location rename plain → shared, ms |
| -----: | -------------------------------------: | ---------------------------------------: |
|  1,000 |                            4.63 → 5.60 |                              6.18 → 7.53 |
|  3,000 |                          12.51 → 13.73 |                            19.57 → 22.29 |
| 10,000 |                          44.86 → 46.85 |                            76.42 → 77.53 |
| 20,000 |                          60.55 → 63.70 |                            88.46 → 95.48 |

One warm-up and five alternating pairs on precomputed input projections. These compare the same narrow source operations with and without Yjs. Both validate the resulting source once. At 20k the rename interquartile ranges were 88.29–90.60 and 95.15–108.45 ms. A synchronized editor still pays meaningful structured-edit costs.

**Existing Modeling control.** An additional offline probe used the same fixtures, pre-parsed `ModelingYamlDocument` and `mutateModelingYaml` with a cloned proposal. Change Customer.properties.code.type to integer or rename Customer to Client with explicit rename context. Compare the returned persistence string directly and through a staged transaction. At 20k, across five alternating pairs, property mutation measured 50.28 → 104.96 ms and rename 57.67 → 115.87 ms. Wrapping the serializer required one new range-validating parse versus zero for the warmed native mutation. Both paths preserved the serializer output exactly, but the serializer added one terminal LF relative to the strict lexical target on all eight size/operation pairs. Do not generalize this adapter to arbitrary source-sensitive operations. Prefer lexical ranges and share the validated projection.

**Lifetime.** A 20k source occupied 361,613 UTF-8 bytes and encoded to 361,632 bytes. The sampled single insertion delta was 20 bytes. Peak sampled process heap across the run reached about 225 MiB including AST work. Process samples repeat across operations of a cell. In 100 creation/destruction cycles, two collections across event-loop turns left zero observed weak references alive for wrappers, documents, texts, undo managers, callbacks, projections, positions and update buffers. Heap moved from 9.89 to 9.96 MB. The 1k text remained 19,847 bytes while encoded state grew from 19,866 to 19,894 / 19,984 / 20,886 after 10 / 100 / 1,000 insert-delete pairs. Default GC remained enabled. This is a bounded observation with live undo history. Long sessions still require budgets.

## Original candidate verification

After reuse, HEAD, file inventory and all 72 historical file hashes matched the original manifest. The test tree used a clean archive plus the executable overlay above. No confidential test input belongs in the diff.

| Check                                                              | Result                                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forced production builds and forced lint, typecheck and unit tasks | 16 + 24 tasks successful, zero cached tasks. All 17 version manifests aligned.                                                                                                                                         |
| Monorepo unit tests                                                | 1,413 passed including 39 dedicated collaboration tests.                                                                                                                                                               |
| Script and runner tests                                            | 86 passed.                                                                                                                                                                                                             |
| Backend integration and E2E                                        | 103 and 76 passed, including migration 0018 compatibility, import atomicity, promotion recovery and concurrent saves.                                                                                                  |
| Worker integration                                                 | 38 passed with Piscina and object storage.                                                                                                                                                                             |
| Real services                                                      | 20 gate checks, four edit cycles, 13 limit checks, exact 20,000-line export and reimport including final LF, two business checks and 23 interaction checks.                                                            |
| Trusted historical rules                                           | All three private bundles verified against trusted hashes. A → B → C → A returned 20, 12, 9 and 20 diagnostics. Only the last evaluation reused cache. Each measured edit cycle produced one PUT, one job and one run. |

A fresh production frontend build at the base and another on the candidate had identical relative filenames and SHA-256 values for all 645 JavaScript and CSS assets. Initial size was 834.71 kB. Hard budgets passed. Existing Modeling stylesheet and CommonJS warnings and four accessibility warnings remain. These checks cover emitted assets and tested behavior only.

**Browser gate.** All 112 discovered Playwright scenarios passed in two disjoint groups (103 + 9), one worker and zero retries. The first launcher stopped during discovery because diagnostic sessions were missing. Preparing those sessions before discovery resolved setup without changing tests or rerunning a failed scenario. The two published diagnostic volumes contained 1 and 4,508 findings. Coverage includes HTTP 304 reuse, diagnostics navigation, oversized draft recovery, Swagger and Ace lifecycles.

**Live checks.** YAML 1/1, Modeling 26/26 and Paths 9/9 passed. The annotation, marker and cursor matched the saved YAML. HTTP 304 created zero jobs. A lost acknowledgement followed by a repeated PUT produced one job and one Spectral run. No mandatory scenario was skipped.

## Proposed revision coordination contract for M1.2a

Keep a single authorized owner per workspace, project and epoch. Bind each proposal to its exact committed revision and ETag, observed working sequence, source digest and operation identity. Revalidate authorization, admission, projection and semantic preconditions at that owner. Serialize acceptance. Return a working receipt separately from durable acknowledgement.

Allow one save in flight and coalesce the newest eligible successor. Bind each save request identity to immutable bytes. Resolve ambiguous completion before retrying those same bytes. Advance the committed identity only from a confirmed revision. Preserve edits beyond the acknowledged sequence. Freeze stale writers on conflict, revocation or epoch changes, retain the draft for export, and require explicit rebase or reset. Keep publication fencing and lint ordering with the existing save path.

Open questions include durable epoch ownership, causal rejection across reconnects, protected source visibility, semantic review, bounded history and recovery across owner loss. This contract remains a proposal.

## Integrity review on main `6a566f2b096f3bac1238d927463bc9435e75b91f`

The expanded 47-case suite covers the delayed title, repeated visible text, explicit and decorated private keys, cross-boundary anchors, replica identity and rejected operations with undo and redo. Refusal preserves the authoritative vector and observation. A fresh replica can submit a reduced edit while the refused draft stays available. This quarantine is local to the original sender object. It cannot cover relayed or re-encoded history. The PR records the final commit and gate results separately.

## Decision

**GO for isolated M1.1 review. NO GO for production collaboration.** Keep the application disconnected. Source fidelity holds for the tested lexical operations. Arbitrary serializer changes, semantic conflict resolution, shared admission across processes and durable recovery remain unqualified. No revision coordinator was implemented.
