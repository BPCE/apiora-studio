# Default ruleset sources in S3 and PVC-free backend storage

Date: 2026-12-09. Branch: `feature/paths-reordering`.
This work joins the existing MR scope in a separate storage commit. The user
clarified that “default Guidelines” means the Git sources of default Spectral
rulesets. Documentary Guidelines remain in PostgreSQL. No production PVC is
removed and no deployment is performed.

## Audit: existing responsibilities and all local storage consumers

| Consumer                                                                    | Previous storage                                                       | Current behavior                                                                                                                   |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Documentary Guidelines CRUD/order                                           | PostgreSQL `guidelines.content`                                        | Unchanged; no Git bootstrap exists for these documents                                                                             |
| Current project revisions                                                   | S3 snapshots + PostgreSQL revision metadata                            | Existing adapters and save protocol unchanged                                                                                      |
| Legacy project reads, metadata backfill, title update and snapshot adoption | `w/{workspaceId}/projects/{projectId}/spec.yaml` through `StoragePort` | The same port reads S3; no local fallback                                                                                          |
| Project/workspace deletion                                                  | Local `w/...` prefix through `StoragePort`                             | Deletes only the corresponding mutable S3 prefix; immutable revision behavior unchanged                                            |
| Default Git source cache                                                    | `rulesets-cache` under `APIORA_STORAGE_ROOT`                           | Complete source archive in S3; clone/materialization only in temporary directories                                                 |
| Builtin source catalogue                                                    | `catalog/rulesets-global/{id}`                                         | A complete archive at a new source identity; existing published versions are reused                                                |
| Uploaded/custom Git source create/update                                    | Local catalogue plus rename/backup protocol                            | Complete archive under a unique source prefix, then existing SQL metadata update; rollback removes only its own unpublished prefix |
| Ruleset detail without an active version                                    | Local entry file                                                       | Materialized source entry from S3; no Git call                                                                                     |
| Initial catalogue activation and non-Git sync                               | Local dependency tree                                                  | Operation-scoped source materialization from S3; same bundle preparation and activation operations                                 |
| Explicit Git candidate sync                                                 | Temporary Git clone, immutable S3 bundle                               | Unchanged; explicit sync may access Git and does not implicitly promote a version                                                  |
| Ruleset deletion                                                            | Local catalogue prefix                                                 | Corresponding mutable source prefix in S3                                                                                          |
| Worker                                                                      | PostgreSQL queue + immutable S3 snapshots/bundles                      | Unchanged; no source clone or PVC required                                                                                         |

The audited runtime references are the configuration, local adapter, ruleset cache,
seeder, importer, catalogue service and project/ruleset/workspace port consumers.
The two file-path utility files have no production call sites. Legacy test-only
lint adapters retain filesystem fixtures; they are not deployed worker code.
There are no Kubernetes manifests or Helm charts in this repository.
The previous Compose setup mounted `apiora_data:/data`. Compose now runs the
backend with a read-only root and writable temporary storage. PostgreSQL and
SeaweedFS keep their existing data volumes.

The old directory is **not exclusively reproducible**: custom source trees and
legacy contracts can contain user data. The existing immutable S3 adapters alone
did not replace `STORAGE_PORT`, its local source imports or its Git cache.
`APIORA_S3_PROJECT_IDS` was not a switch for those responsibilities.

## Architecture and configuration

`STORAGE_PORT` resolves directly to the existing S3 adapter. The API shares one
injected S3 client across mutable objects, immutable snapshots and published
bundles. SeaweedFS supplies the service in Compose. For other deployments, configure the
S3 endpoint, bucket and credentials. PostgreSQL retains its existing data.

An explicit `APIORA_RULESET_PATH` remains a read-only input for a self-contained
ruleset, including the offline test fixture. It is published through S3 and
temporary files are released after bootstrap. Legacy SQL storage keys are still
read from S3 after an operator copies the associated nondefault objects.

Object keys in the configured bucket:

```text
storage/rulesets/sources/default/{source-identity}/.apiora-source.json
storage/catalog/rulesets-global/{ruleset-id}/sources/{source-id}/.apiora-source.json
storage/w/{workspace-id}/projects/{project-id}/spec.yaml  # legacy mutable files only

rulesets/bundles/{bundle-hash}.json                     # unchanged published bundles
projects/{project-id}/snapshots/{content-hash}.yaml     # unchanged snapshots
```

The default source identity identifies the configured repository/ref and expected
preset entry list. It does not change any lint or bundle hash algorithm. Each
archive is a single JSON object with a versioned manifest, relative paths, base64
file bytes, lengths and SHA-256 integrity checks using the existing hash helper.
No `.git`, `node_modules`, symlinks or special files are persisted. Traversal,
duplicate paths, malformed manifests and inconsistent lengths/digests are refused.
Limits are 10,000 files, 50 MiB decoded data and 75 MiB encoded archive.
A default repository containing one of the generated root bootstrap filenames
(`manifest.json`, `apiora-default-ruleset.yaml`, `apiora-needs-ruleset.yaml`) is
refused explicitly rather than silently overwriting its original files.

Whole-object PUT is the completeness boundary. A verified GET follows publication
before SQL can reference a custom source. An uploaded orphan after SQL failure is
safe; existing referenced prefixes and published bundles are never overwritten by
source replacement. The archive is validated completely before extraction.
Temporary directories are removed on success and failure. Ordinary consultation
never clones Git. No additional cache/expiry policy is introduced.

## Bootstrap, concurrency and failure semantics

1. Existing active versions are retained immediately, with identical IDs, object
   references and bytes. Restart does not re-register or promote them.
2. If initialization is needed, a PostgreSQL transaction-scoped advisory lock
   serializes builtin catalogue initialization across replicas. A separate lock
   for the source identity protects cold-source acquisition. These are storage
   bootstrap locks, unrelated to lint jobs, leases or promotion fencing.
3. A complete existing source archive is materialized without Git. Otherwise Git
   is cloned into an ephemeral directory using the existing clone implementation.
4. The complete working tree is retained, including dependencies outside the
   `rulesets/` directory. Every preset's dependency closure is validated with the
   existing bundle preparation before publishing the archive. Generated Needs and
   default overlays preserve the existing composition.
5. Presets are prepared through the existing catalogue/version operations. All
   local bootstrap copies are released afterward. Calls on one cache instance
   share their in-flight initialization.

A successful HEAD indicates presence. Only a genuine object 404 is a miss; the
bucket is checked to distinguish a missing key from an inaccessible/missing
bucket. Authorization errors, transport errors, timeouts and service failures
propagate and do not trigger a clone. Malformed/partial archive content fails
closed; it is not silently replaced or interpreted as absence. A normal failed
PUT cannot publish a partial readable archive. Retry reuses a complete prior
object or reacquires an absent one. A terminated database transaction releases its
bootstrap lock automatically; no Redis or queue is added.

When Git is unavailable, existing S3 sources or already-active versions still
allow startup. If both required sources and Git are unavailable, startup fails.
A bootstrap-required S3 failure fails startup. When versions are already active,
the API can start, but S3 bucket unavailability makes `/v1/health/ready` return 503
across deployments. `/v1/health/live` remains process liveness. Readiness also retains its
PostgreSQL check. Bucket readiness does not checksum every stored object on each
probe. There is no permanent filesystem fallback.

Mutable refs retain their cached source snapshot across restarts. Explicit Git
sync continues to create candidates under the existing lifecycle; promotion
remains explicit. Changing a configured source/ref selects its own source cache
identity when a bootstrap is required. Pinning a ref is recommended operationally.

## User-data inventory and optional copy

Build the backend first. Run the following with explicitly supplied database and
S3 environment variables against an operator-controlled, backed-up PVC directory:

```sh
node scripts/storage-pvc-inventory.mjs --storage-root /path/to/pvc-backup
```

The default is read-only. It inventories legacy project rows and custom ruleset
sources, checks S3 presence, and reports unrecognized local files. It does not dump
contract content or credentials. Existing builtin directories and the default Git
cache are identified as reproducible; they are never migrated by this script.

If legacy user data requires copying, stop writes and retain the original backup.
After operator review, the explicit opt-in command copies only nondefault data:

```sh
node scripts/storage-pvc-inventory.mjs --storage-root /path/to/pvc-backup --publish-nondefault
```

This copies legacy project bytes and complete custom source trees, preserving
original SQL keys and references. It verifies transferred content, is repeatable,
refuses conflicting existing S3 bytes, and never deletes local files or changes
SQL pointers. The source archive plus original custom entry key supports both
legacy detail reads and dependency-complete preparation. New source imports use
unique archive prefixes. Unexpected files, missing nondefault local sources or
conflicts require investigation; a clean exit alone is not permission to delete
any volume. Back up PostgreSQL and S3 as well. This is not a default-Guidelines
migration and it does not migrate or republish immutable versions.

## Kubernetes rollout and PVC decommissioning

For deployments that use a persistent volume claim (PVC), apply
these changes after reviewing the inventory:

1. Preserve existing PostgreSQL and S3 secrets/configuration and all immutable
   snapshot/bundle objects. Confirm the application principal has bucket access,
   object GET/HEAD/PUT, prefix listing and deletion for its mutable `storage/`
   namespace, plus existing permissions for published immutable objects.
2. Remove the obsolete application `/data` mount and its Deployment volume
   declaration. Remove `APIORA_STORAGE_BACKEND` and `APIORA_STORAGE_ROOT` from the
   deployment configuration, along with directory setup specific to that mount.
   Retain unrelated mounts, certificates and secrets.
3. Provide writable ephemeral `/tmp` (for example an `emptyDir` with a reviewed
   512 MiB limit) and sufficient container memory for bounded source archives,
   clones and bundle preparation. Root filesystem can remain read-only. No
   persistent Git checkout is required. Retain any required CA certificates for Git and S3.
4. Test cold bootstrap, warm restart with Git blocked, multiple API replicas,
   candidate sync/promotion and a contract save/lint/read using the deployed worker.
   Verify readiness during an object storage outage and after recovery.
5. Observe the rollout without the application data mount. Preserve the detached
   PVC and backups until explicit operational approval authorizes deletion.

Local Compose creates the configured bucket through SeaweedFS mini and starts
the API after the database migration and SeaweedFS healthcheck. The worker starts
after API readiness. `pnpm docker:up` reads the identity from the Compose worker
image and supplies it to both services. The removed application volume remains
available for offline inventory if it exists.

## Rollback

Before rollout retain the previous image/configuration, PostgreSQL backup, S3
backups and original PVC. The least disruptive rollback is to restore the prior
validated image while retaining its compatible immutable snapshots/bundles.
A version of the application predating S3 source support cannot read new archive
source keys, so a filesystem rollback is **not** a configuration-only operation
after new S3 source writes. Stop writes, inventory those new sources, restore a
consistent backed-up catalogue/source state or explicitly export them before
using the older image. Never delete or rewrite published version objects to roll
back source storage. Default Git sources can be reacquired; custom source trees
and legacy contracts must be preserved. No automated destructive rollback or PVC
removal command is supplied.

## Validation and provider limits

Validation results are recorded below after the final checks. Real integration
uses isolated PostgreSQL containers, SeaweedFS S3-compatible storage, real local
Git repositories, two built NestJS processes and the built Piscina worker. GitHub
failure is reproduced by making the fixture repository unavailable; this checks
the Git acquisition boundary without relying on a public service. Authorization
and transport faults additionally use focused adapter/bootstrap tests.

Local tests do not cover the target deployment environment. Bucket permissions,
TLS/proxy behavior, whole-object consistency, request size limits, timeout policy,
resource limits and deployment manifest changes must be validated in that environment. No
AWS-specific service, new conditional-write protocol, queue, job mechanism or
compiled-ruleset cache is introduced by this change. Existing immutable-object
conditional writes keep their previous behavior.

No documentary Guidelines, frontend, Modeling, Spectral engine, Piscina runner,
compiled-ruleset cache, lint hashing/deduplication, PostgreSQL job logic or
diagnostic publication code is modified. Changes to `RulesetCacheService` concern
only its Git source bootstrap; its name must not be confused with the worker's
compiled-ruleset cache.

## Baseline checks for the initial S3 change

| Check                                                                            | Result                                          |
| -------------------------------------------------------------------------------- | ----------------------------------------------- |
| Backend unit suites                                                              | 199 passed across 53 files                      |
| Complete backend integration suites                                              | 96 passed across 7 files                        |
| Backend E2E suites                                                               | 70 passed across 15 files                       |
| Worker unit suites                                                               | 31 passed across 4 files                        |
| Dedicated PVC-free integration scenarios                                         | 11 passed, included in the 96 integration tests |
| Backend ESLint                                                                   | Passed without warnings                         |
| Backend TypeScript check                                                         | Passed                                          |
| Backend production build                                                         | Passed                                          |
| Worker build and typecheck                                                       | Passed                                          |
| Prettier on affected backend TypeScript, new report, script and Compose override | Passed                                          |
| S3 Compose override configuration validation                                     | Passed                                          |
| Inventory script JavaScript syntax                                               | Passed                                          |
| Git whitespace check                                                             | Passed                                          |

**396 executed tests passed, zero failed, zero skipped.** Replays of the dedicated
integration scenarios are not counted twice. The earlier frontend, studio-spec
and Chromium results remain documented in `linter-tab-indicator.md`; those suites
were not rerun for this backend-only change. No Angular budget was modified.

The eleven dedicated real integration scenarios demonstrate:

1. Two concurrent cold source initializers publish one source archive.
2. Restart reads S3 successfully while the Git repository is unavailable.
3. Two built NestJS processes and the real worker start without usable local
   storage; project import, lint success and reloaded YAML remain correct. A
   separate S3-unavailable replica reports readiness 503 and liveness 200.
4. Failed Git acquisition cleans its state; the same source identity initializes
   successfully on retry, including concurrent calls on that same service.
5. Concurrent preset initialization and restart retain the same three version
   identities, hashes and object keys; each stored bundle verifies successfully.
6. Custom Git sources preserve dependencies within and outside `rulesets/`,
   survive clone cleanup, and protect finalized data from a late rollback.
7. Failed publication exposes no complete archive and permits retry.
8. Partial/corrupt archives are rejected.
9. Legacy mutable text reads/writes work; prefix deletion preserves a neighbor.
10. Custom source rename/update/sync preserves old sources and published defaults;
    SQL update failure rolls back only its unreferenced candidate source.
11. Inventory performs no writes by default. Explicit nondefault transfer preserves
    original local files, supports detail/preparation, repeats safely and refuses
    conflicts without overwriting existing S3 data.

Unit coverage additionally checks 404 versus 403/timeout/service errors, bootstrap
error propagation, relative source identities, traversal, binary-byte round trips,
Git metadata exclusion, symbolic-link rejection, duplicate paths and temporary
materialization cleanup after success and failure.

Reproduce after installing dependencies and building existing workspace packages:

```sh
pnpm --filter @apiora/backend build
pnpm --filter @apiora/linter build
pnpm --filter @apiora/backend exec jest --runInBand
pnpm --filter @apiora/backend exec jest --config test/jest-integration.json --runInBand
pnpm --filter @apiora/backend exec jest --config test/jest-e2e.json --runInBand
pnpm --filter @apiora/linter test
pnpm --filter @apiora/backend lint
pnpm --filter @apiora/backend exec tsc --noEmit
pnpm --filter @apiora/linter typecheck
node --check scripts/storage-pvc-inventory.mjs
```

The dedicated integration suite can be selected with
`--testPathPatterns=ruleset-source-storage`. It requires Docker and the built API
and worker; it creates and removes its own PostgreSQL/S3 containers and synthetic
Git fixtures. No production service is contacted. Raw logs and test credentials
are not tracked.

## Files in the initial S3 change

- `apps/backend/.env.example`
- `apps/backend/README.md`
- `apps/backend/src/infrastructure/config/configuration.service.ts`
- `apps/backend/src/infrastructure/config/validate-env.ts`
- `apps/backend/src/infrastructure/health/health.controller.ts`
- `apps/backend/src/infrastructure/health/health.module.ts`
- `apps/backend/src/infrastructure/health/storage.health-indicator.ts`
- `apps/backend/src/infrastructure/lint/ruleset-cache.service.spec.ts`
- `apps/backend/src/infrastructure/lint/ruleset-cache.service.ts`
- `apps/backend/src/infrastructure/storage/__tests__/s3-storage.adapter.spec.ts`
- `apps/backend/src/infrastructure/storage/__tests__/source-directory.spec.ts`
- `apps/backend/src/infrastructure/storage/default-ruleset-sources.ts`
- `apps/backend/src/infrastructure/storage/local-fs-storage.adapter.ts`
- `apps/backend/src/infrastructure/storage/postgres-storage-initialization-lock.ts`
- `apps/backend/src/infrastructure/storage/s3-storage.adapter.ts`
- `apps/backend/src/infrastructure/storage/source-directory.ts`
- `apps/backend/src/infrastructure/storage/storage.module.ts`
- `apps/backend/src/modules/ruleset/domain/helpers/__tests__/ruleset-source-location.spec.ts`
- `apps/backend/src/modules/ruleset/domain/helpers/import-ruleset-from-source.ts`
- `apps/backend/src/modules/ruleset/domain/helpers/ruleset-source-location.ts`
- `apps/backend/src/modules/ruleset/domain/services/ruleset-catalogue.service.ts`
- `apps/backend/src/modules/ruleset/domain/services/seed-platform-default-ruleset.service.ts`
- `apps/backend/src/modules/ruleset/domain/use-cases/create-ruleset.use-case.ts`
- `apps/backend/src/modules/ruleset/domain/use-cases/get-ruleset.use-case.ts`
- `apps/backend/src/modules/ruleset/domain/use-cases/update-ruleset.use-case.ts`
- `apps/backend/src/shared/ports/app-config.port.ts`
- `apps/backend/src/shared/ports/ruleset-cache.port.ts`
- `apps/backend/src/shared/ports/storage-initialization-lock.port.ts`
- `apps/backend/src/shared/ports/storage.port.ts`
- `apps/backend/src/shared/tokens/port.tokens.ts`
- `apps/backend/test/integration/ruleset-source-storage.integration.spec.ts`
- `compose.s3.yaml`
- `docs/validation/guidelines-s3-storage.md`
- `scripts/storage-pvc-inventory.mjs`

## S3-only consolidation

This follow-up removes the filesystem adapter and the selection between
filesystem and S3. The application always uses the existing S3 adapter for
mutable and legacy objects. Snapshot and published bundle adapters still use
their original immutable formats and keys.

Removed from the application and its development setup:

- `LocalFsStorageAdapter`, its provider selection and its adapter tests.
- `APIORA_STORAGE_BACKEND`, `APIORA_STORAGE_ROOT`, filesystem path configuration
  and the unused deployment flag `APIORA_S3_PROJECT_IDS`. Historical parity tests
  still exercise the previous release's behavior with explicit fixtures.
- Persistent clone/cache provisioning, disk-based catalogue preparation and the
  backup/rename implementation for filesystem imports.
- The backend image's `/data` creation and ownership setup, its Compose
  application-volume declaration and mount, and the optional `compose.s3.yaml`
  override. Previously created volumes and their contents are retained.
- Persistent E2E storage setup and the empty application storage directory tracked
  in Git. Ignore entries for old local data remain to avoid accidental inclusion.
- Filesystem-specific settings in the development and benchmark harnesses. The
  license copy for Node in the container build uses a checksum-pinned upstream
  notice to support both ARM64 and AMD64.

The S3 consolidation adds or removes no package dependency. The legacy parity
fixtures and tests still use local temporary files to reproduce the previous
release. They do not furnish a runtime storage implementation.

The CI quality workflow builds the API and worker, then executes the dedicated
S3 integration suite and the backend E2E suites. The E2E runner provisions an
authenticated SeaweedFS bucket and PostgreSQL in isolated Testcontainers and
cleans both containers on teardown.

| Check                                              | Result                                              |
| -------------------------------------------------- | --------------------------------------------------- |
| Backend unit                                       | 193 passed                                          |
| Backend integration                                | 96 passed, including 11 dedicated storage scenarios |
| Backend API E2E                                    | 70 passed                                           |
| Worker unit                                        | 31 passed                                           |
| Worker S3 integration                              | 38 passed                                           |
| Backend ESLint, backend and worker typechecks      | Passed                                              |
| Backend and worker builds and three Compose images | Passed                                              |
| Compose configuration and launch script syntax     | Passed                                              |
| Git whitespace check                               | Passed                                              |

**428 tests passed, with zero failures and zero skips.** The dedicated integration
suite starts two NestJS instances and a real worker against SeaweedFS and
PostgreSQL. It verifies import, a revision-aware edit and save, raw YAML export
from the second instance, lint success and reloading the saved bytes after
restart. It also checks warm and interrupted source initialization, custom
rulesets, immutable version preservation, legacy source transfer and readiness
when S3 becomes unavailable.

A separate ARM64 Docker Compose run used a new PostgreSQL database and a new
SeaweedFS bucket. The first boot seeded the three default rulesets from the public
BPCE GitHub repo at commit `14005808ecd2f75f7c05c67f4625cb4e6542e65a`. The
`pnpm docker:up --wait` run brought up the frontend, API, worker, PostgreSQL and
SeaweedFS. The frontend served HTTP and the API returned readiness with both
dependencies up. The API and worker containers had read-only roots and no
persistent mounts. Restarting the API with Git HTTPS disabled preserved the three
published version IDs, hashes and object keys.

Before a Kubernetes rollout, inventory the existing PVC and copy any
nonreproducible legacy objects where required. Validate storage and rollout behavior
in the target environment. Retain the PVC for rollback until deletion is approved.
