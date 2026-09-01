<!-- markdownlint-disable MD060 -->

# File storage

## Index

- Role of storage in Apiora V1.
- `StorageAdapter` contract and paths.
- Live project spec vs catalogs.
- Scale and backup.

## Objective

Store on disk (or volume / future S3-compatible object store):

- the **live OpenAPI contract** per project (`spec.yaml`);
- **Spectral rulesets** and **shared components** in the global catalog (immutable revisions for those artifacts).

PostgreSQL holds **metadata** (projects, pointers, lint cache). Large YAML/JSON **project spec content** lives on the filesystem.

## Project spec: one live file

The retained **V1** model uses:

- **one mutable file** per project, rewritten after debounce when the Yjs document is persisted;
- **no** new file revision on every keystroke;
- export and lint read this stable path.

```text
w/{workspaceId}/projects/{projectId}/spec.yaml
```

On **project creation**, the server writes a minimal starter document:

```yaml
openapi: 3.0.3
info:
  title: <project title>
  version: 1.0.0
paths: {}
```

## Global catalogs (rulesets, shared components)

**Current (admin ruleset catalogue):** Git-backed import stores the **full cloned repository tree** per ruleset (overwrite on import/sync). The Spectral entry file path is recorded in PostgreSQL (`entry_path`); content and extends paths resolve relative to the catalog prefix:

```text
catalog/rulesets-global/{rulesetId}/          # clone root (layout varies by repo)
catalog/rulesets-global/{rulesetId}/.spectral.yml   # example entry
catalog/rulesets-global/{rulesetId}/rulesets/main-ruleset.yaml   # bundled layout example
```

Platform default (builtin seed) may use a single overlay file under the same prefix.

**Target (immutable revisions, later):**

```text
catalog/rulesets-global/{rulesetId}/revisions/{revisionId}.yaml
catalog/components-global/{componentId}/revisions/{revisionId}.json
```

Metadata and `storage_key` in PostgreSQL.

## `StorageAdapter` contract

- `readText(key)` / `writeText(key, content)` (or stream variants)
- `exists(key)`, `delete(key)` (admin / GDPR)
- Implementations: `LocalFsStorageAdapter` (`APIORA_STORAGE_ROOT`), future S3-compatible adapter

Relative keys only, no `..` traversal.

## Persistence after Yjs editing

```mermaid
sequenceDiagram
  participant C as Yjs clients
  participant Collab as CollaborationModule
  participant FS as StorageAdapter
  participant Lint as Lint worker
  C->>Collab: sync CRDT
  Collab->>Collab: debounce (e.g. 2 to 5 s idle)
  Collab->>FS: write spec.yaml
  Collab-->>C: WS spec.persisted
  Collab->>Lint: enqueue
  Lint->>FS: spectral lint spec.yaml
  Lint-->>C: WS spec.lint.completed
```

## Compression and hash

- Live project spec: **no gzip** (file readable directly by Spectral CLI).
- Catalog revisions: optional gzip; SHA-256 on canonical content for integrity.

## Scalability

| Mode | Note |
|------|------|
| Single instance + local volume | Dev / small production |
| N instances + RWX volume | Same `spec.yaml` path for all pods |
| N instances + object storage | Adapter swap without changing domain modules |

## Backup

- PostgreSQL: scheduled dumps.
- File volume: snapshot or replication of `w/` and `catalog/` prefixes.
- Consistency: atomic write (tmp + rename), then optional DB update (`updated_at`, lint flags).

## Out of V1 scope

- Immutable history of every `spec.yaml` revision (V2 if audit needed).
- Git as source of truth for **project** specs (ruleset catalogue already uses Git import + manual sync).
