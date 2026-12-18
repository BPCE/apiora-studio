# File storage

S3 is the backend's persistent object store. The API and worker share a bucket and
connection settings. Local development uses the SeaweedFS service in Docker Compose.
Other deployments use the configured S3-compatible endpoint. PostgreSQL retains project and ruleset
metadata, revision pointers, lint state and documentary Guidelines.

| Content | S3 key |
| --- | --- |
| Immutable contract revision | `projects/{projectId}/snapshots/{contentHash}.yaml` |
| Published ruleset bundle | `rulesets/bundles/{bundleHash}.json` |
| Default Git source archive | `storage/rulesets/sources/default/{sourceIdentity}/.apiora-source.json` |
| Custom source archive | `storage/catalog/rulesets-global/{rulesetId}/sources/{sourceId}/.apiora-source.json` |
| Legacy contract awaiting snapshot adoption | `storage/w/{workspaceId}/projects/{projectId}/spec.yaml` |

The existing snapshot and bundle adapters read immutable objects. The S3
implementation of `StoragePort` handles source archives and legacy mutable keys.
SQL stores references under the existing revision and publication lifecycle.

The API clones Git and materializes relative ruleset dependencies in isolated
temporary directories. It releases those files after bootstrap or the operation.
Readiness checks PostgreSQL and the configured bucket.

See the [storage engineering report](../validation/guidelines-s3-storage.md) for
source bootstrap, historical data preservation and Kubernetes rollout.
