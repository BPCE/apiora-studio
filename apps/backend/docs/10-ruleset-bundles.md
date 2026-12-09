# Immutable catalogue bundles

This document records the phase 3 catalogue integration. For the subsequent switch
to Piscina as the sole engine, see the [phase 6 report](../../../docs/validation/linter-v2/phase-6.md)
and [linter README](../../linter/README.md).

The backend owns additive migration `0014_ruleset_catalogue_versions`. Old versions
without an S3 object remain readable for transition but cannot be promoted.
`ruleset_active_versions` holds the current pointer, with a composite FK ensuring
the version belongs to the ruleset. `ruleset_versions` retains exact S3 references,
transport SHA-256, size and optional import commit. No old object or result is deleted.

## Administrative operations

Existing routes remain protected by the administrator role:

- `POST /v1/admin/rulesets/:id/sync`, optional body `{ "gitToken": "…" }`: builds
  and stores a **candidate**, returning its version. This replaces the former
  mutable-ruleset detail response. No promotion or filesystem catalogue rewrite.
- `GET /v1/admin/rulesets/:id/versions`: versions stored and checked at creation.
- `POST /v1/admin/rulesets/:id/promotions`, body
  `{ "versionId": "UUID", "makeDefault": false }`: checks the S3 object, then
  commits the active pointer and relint event in a transaction. `makeDefault: true`
  also changes the platform default. Returning to an older version uses the same route.

For presets, Git synchronization uses configured source and preset entry; Business
retains `main-businessapi-release-ruleset.yaml`. Needs is included in the candidate
preset overlay; custom entries retain their explicit graph without implicit rules.
A local override without Git is frozen from its existing catalogue tree. Git
imports are prepared in a temporary directory at the actual checked-out commit;
a requested SHA is fetched and verified. Read tokens are not persisted. No download
takes place during analysis.

The previous batch's source bundle is stored in `rulesets/bundles/<bundleHash>.json`
without another copy of business files. `IfNoneMatch: '*'`, then GET verifying
SHA-256/size, prevent silent rewriting. `loadRulesetBundle` verifies the manifest.
The SQL reference is inserted only after these checks. Manifest SHA-256 and
transported-byte SHA-256 are distinct.

## Transactions and recovery

A shared PostgreSQL advisory lock precedes producer/publisher project locks.
Promotions take its exclusive form without locking projects. This permits concurrent
saves, serializes short promotions across pods and protects platform-default changes.
No S3 or Spectral call runs inside these transactions.

Saves resolve the effective version in their transaction rather than relying on the
phase 2 environment variable, which remains a fallback for an entry not yet activated.
Selection changes for projects with snapshots create a lint request in the selection
transaction. Creating/selecting a filesystem project leaves a durable targeted
intent in `ruleset_promotions` (`reason=creation/selection`); it does not change the
active pointer.

Every promotion records a durable intent with UUID cursor, token and lease expiry.
The backend resumes it every five seconds in pages of 25 projects. Jobs and cursor
commit together; the lease is checked after lock waits. Conditional renewal every
ten seconds for the default thirty-second lease supports slow storage operations.
An expired lease cannot renew; its token still fences checkpointing and publication.
Request identity derives from `(event, project)`. An old event always resolves current
selection/effective version. Creation/selection changes cover projects entering
behind an already traversed cursor.

Additive migration `0015_relint_retry_isolation` adds a parent and availability time
to intents. A project read/conversion failure creates a retry intent unique by
`(parent, project)` in the transaction advancing the parent cursor. Other projects
continue. A failed targeted intent stays unfinished and becomes available after ten
seconds; it does not create a chain of intents. Finishing the parent scan means its
consumers were distributed, not that retries succeeded. Pending legacy-job
redistribution also runs if promotion processing fails.

> The following paragraphs describe the historical rollout. Current deployments
> route all object storage through S3, including legacy contract reads.

Promotion never changes S3 storage activation. Only projects authorized by
`APIORA_S3_PROJECT_IDS` are converted from the filesystem; projects already holding
an immutable revision stay on S3. Authorized conversion uses CAS saving and stable
identity before the transactional checkpoint. A missing file or unavailable S3
leaves a durable unfinished retry. Do not remove the legacy file before conversion.

Consumers outside S3 activation are also relinted through a targeted intent, but
YAML stays on the filesystem. The runner uses `lintFile()` with the effective
immutable bundle and publishes with a dedicated generation. Publication and intent
completion are atomic and conditional on generation, version, token and lease expiry.
No snapshot/job pretending to reference a missing snapshot is created. Filesystem
saves invalidate earlier analyses without erasing diagnostics; promotion alone does
not impose `If-Match` on these saves. Local writes use atomic rename. An actual S3
conversion racing a filesystem save retains conflict checks and may require editor reload.

## Transition to the future engine

The legacy scheduler remains the bounded executor at this stage. A small recovery
loop rereads its current `queued` jobs with a ten-second redistribution delay: a crash
between batch commit and in-memory scheduling does not lose the relint. Multiple
pods may run the same legacy analysis; transactional generation/revision/version
checks permit only one publication. This bridge does not replace future v2 leases
or claim Piscina execution.

For an activated catalogue, the legacy runner reads/verifies the S3 bundle,
materializes one temporary JSON and executes it in its existing worker. Publication
records the actually executed version. The mutable path is no longer consulted.
Old callbacks without a bundle and results for a no-longer-effective version are
rejected immediately, before fanout. The existing guard against a legacy scheduler
after switching to another engine remains.

Diagnostics reads retain historical bytes and timestamps. Optional `stale` signals
an outdated version, revision or generation without rewriting diagnostics. Restarting
the seed does not automatically restore Business as default after administrative promotion.

OpenAPI `$ref` remains distinct from ruleset dependencies: this batch provides no
S3 document context. Spectral's existing relative-reference limit without a source
URI is unchanged, including with `lintFile()`; parity corpus covers it explicitly.
Non-local JavaScript imports remain rejected per the first-batch contract. No LRU,
Piscina, linter application or garbage collector is added in this batch.

## Isolated verification

```sh
pnpm exec turbo run build typecheck test --filter=@apiora/oas-spectral --force
pnpm --filter @apiora/contracts build
pnpm --filter @apiora/backend exec tsc --noEmit -p tsconfig.build.json
pnpm --filter @apiora/backend test:integration --runInBand
```

Integration tests use their own PostgreSQL/S3 containers without migrating the
development database. Real Scality BPCE is not required; the same AWS SDK
configuration is used for Scality, SeaweedFS and LocalStack.
