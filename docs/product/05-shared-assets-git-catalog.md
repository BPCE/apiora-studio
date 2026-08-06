# Shared Assets: catalogue Git-backed (org + workspace)

Specification for connecting customer Git repositories (design authority) to Apiora, indexing reusable API assets (schemas and contracts), and using them in the API journey. Targets **self-hosted / open-source** deployments: each instance has its own catalogs, not a global Apiora SaaS repository.

Related: [Scope and Vision](./01-scope-and-vision.md), [Features and Flows](./03-features-and-flows.md). Supersedes a storage-only filesystem catalog for asset **content** (metadata index in PostgreSQL remains). See [File Storage](../architecture/04-file-storage.md).

---

## 1. Objectives

| Goal | Detail |
|------|--------|
| Reuse existing governance | Connect **existing** Git repos (GitHub, GitLab, Bitbucket) without imposing a single Apiora-owned repo worldwide |
| Two catalog scopes | **Org** (all workspaces on the instance) and **Workspace** (team library) |
| Git as source of truth | Asset bytes live in the customer repo; Apiora **does not** persist shared assets under `APIORA_STORAGE_ROOT` |
| Journey integration | Pick schemas or contracts into the live project `spec.yaml` (inline merge or external `$ref`) |
| Reliable classification | Deterministic validation with `@apidevtools/swagger-parser`; optional Spectral for **quality** (same stack as project lint) |
| Scalable sync | Scoped directory roots, incremental `git diff`, no full-repo scan of thousands of YAML files |

**Out of scope for this document:** named users and fine RBAC (V2/V3), AsyncAPI/Arazzo asset kinds (future profiles), MCP as the catalog engine.

---

## 2. Product model

### 2.1 Three artifact layers

```text
1. Project journey spec     w/{workspaceId}/projects/{projectId}/spec.yaml
                            Storage Apiora + Yjs (unchanged V1 model)

2. Org shared assets        Customer Git repo(s), scope = org
                            Indexed in PostgreSQL; visible to all workspaces

3. Workspace shared assets  Customer Git repo(s), scope = workspace
                            Indexed in PostgreSQL; visible to that workspace's users
```

### 2.2 Roles and Git operations

| Scope | Who connects the repo | Who reads the catalog | Who publish (commit / push) |
|-------|------------------------|------------------------|-----------------------------|
| **Org** | Platform admin | All workspaces on the instance | Admin only |
| **Workspace** | Admin and/or workspace configuration | Users of that workspace (V1: shared workspace JWT; later: named users) | Workspace users via **Publish** button (technical Git user with write access to the workspace repo) |

Technical Git identities (PAT or GitHub App) are stored per instance (secrets vault / env), scoped to the connected repositories only.

### 2.3 Deployment context (OSS)

- **No** central Apiora catalog for all customers.
- Each installer connects **their** design authority repos to **their** Apiora instance.
- Same product binary; configuration and indexes are per instance.

---

## 3. Architecture overview

```mermaid
flowchart TB
  subgraph git_customer [Customer Git]
    ORG_REPO[Org assets repo]
    WS_REPO[Workspace assets repo]
  end
  subgraph apiora [Apiora instance]
    ADMIN[Platform admin]
    WS[Workspace]
    SYNC[Git sync worker]
    CLS[AssetClassifierService]
    IDX[(PostgreSQL asset_index)]
    PICK[Shared Assets / Modeling picker]
    PROJ[spec.yaml projects]
  end
  ADMIN -->|connect org repo| ORG_REPO
  WS -->|connect workspace repo| WS_REPO
  ORG_REPO --> SYNC
  WS_REPO --> SYNC
  SYNC --> CLS
  CLS --> IDX
  IDX --> PICK
  PICK --> PROJ
```

---

## 4. Git connection and discovery

### 4.1 No naive full-repo scan

Apiora must **not** list and parse every `.yaml` / `.json` in the monorepo (CI, Kubernetes, `tsconfig`, etc.).

**Discovery** is configured per `GitAssetSource`:

| Mechanism | Description |
|-----------|-------------|
| **Discovery roots** (default) | Admin or workspace UI selects path prefixes, e.g. `governance/models/`, `apis/`. Only files under these prefixes are candidates. |
| **Optional external index** | Customer CI publishes one inventory file (JSON/YAML); Apiora reads paths + kinds from that file (zero Apiora-branded file required in repo). |
| **Optional `apiora.catalog.yaml`** | Explicit asset list for edge cases; not required for all customers. |
| **Onboarding agent** (optional) | Suggests discovery roots once; human validates; production sync stays deterministic. |

Stored in PostgreSQL on the instance, not necessarily in the customer repo.

### 4.2 Listing and sync

1. **List files**: Git tree API or `git ls-tree` limited to `discoveryRoots` and extensions `.yaml`, `.yml`, `.json`.
2. **Initial sync**: parse and classify each candidate (parallel workers).
3. **Incremental sync**: webhook or poll → `git diff` between commits → reprocess **changed paths only**.
4. **Report**: indexed / skipped / invalid counts with paths (admin UI).

### 4.3 Fast rejects (before parser)

- File size above threshold (e.g. 2 MB) → skip.
- Obvious non-API roots: `compilerOptions`, `apiVersion:` (Kubernetes), `kind: Deployment`, etc. → skip.
- Files outside configured roots → never read.

Example: repo contains 2000 YAML files but only 150 under `governance/models/` → **150** parser runs, not 2000.

---

## 5. Asset classification and validation

### 5.1 Asset kinds (V1 target)

| Kind | Meaning |
|------|---------|
| `contract` | Full OpenAPI 2.x or 3.x document |
| `schema` | OpenAPI schema object (shared model), usually **without** `openapi` / `swagger` at file root |

Future: `parameter`, `example`, AsyncAPI profile, etc.

### 5.2 Contract detection (structural)

A **contract** document must have at the root:

| OpenAPI version | Required root keys |
|-----------------|-------------------|
| 3.x | `openapi` (semver string) + `info` (at least `title`, `version`) |
| 2.x | `swagger: "2.0"` + `info` |

`paths` may be `{}` (models-only contract). Files like `toto: tata` or bare config YAML are **not** contracts.

### 5.3 Validation library: `@apidevtools/swagger-parser`

**Primary tool** for `isValidOpenApiContract(content: string): Promise<boolean>`:

```ts
import SwaggerParser from '@apidevtools/swagger-parser';

export async function isValidOpenApiContract(content: string): Promise<boolean> {
  try {
    const doc = await SwaggerParser.parse(content);
    await SwaggerParser.validate(doc);
    return true;
  } catch {
    return false;
  }
}
```

- Accepts YAML and JSON.
- Covers OpenAPI 3.x and Swagger 2.x in one flow.
- Rejects invalid structures even when `openapi` is present.

**Not** used for this feature: [openapi-examples-validator](https://www.npmjs.com/package/openapi-examples-validator) (validates **examples inside** an existing spec, not “is this file a contract?”).

### 5.4 Schema fragment validation

Standalone schema files typically have **no** `openapi` / `swagger` at root. `SwaggerParser.validate` on the raw fragment often fails.

**Approach:** wrap the fragment in a minimal probe document, then validate:

```ts
const wrapped = {
  openapi: '3.0.3',
  info: { title: '__apiora_probe__', version: '0.0.0' },
  paths: {},
  components: { schemas: { __Probe__: fragment } },
};
await SwaggerParser.validate(wrapped);
```

`isValidOpenApiSchemaFragment(content): Promise<boolean>` uses this pattern (or AJV against JSON Schema / OpenAPI Schema Object rules).

### 5.5 Classifier pipeline

```ts
type AssetKind = 'contract' | 'schema';
type ClassifyResult = { kind: AssetKind } | { kind: null; reason: string };

export async function classifyAssetContent(content: string): Promise<ClassifyResult> {
  const doc = parseYamlOrJson(content);
  if (!doc) return { kind: null, reason: 'parse_error' };

  if (isContractRoot(doc)) {
    return (await isValidOpenApiContract(content))
      ? { kind: 'contract' }
      : { kind: null, reason: 'invalid_contract' };
  }

  if (await isValidOpenApiSchemaFragment(content)) {
    return { kind: 'schema' };
  }

  return { kind: null, reason: 'not_openapi_asset' };
}

function isContractRoot(doc: Record<string, unknown>): boolean {
  return (
    (typeof doc.openapi === 'string' && doc.info != null) ||
    (doc.swagger === '2.0' && doc.info != null)
  );
}
```

**Examples:**

| Content | Result |
|---------|--------|
| `toto: tata` | Rejected (`not_openapi_asset`) |
| `openapi: 3.0.3` + valid `info` + valid structure | `contract` |
| `type: object` + `properties` (valid fragment) | `schema` |
| `type: object` empty (gaming the filter) | May pass structural check; quality is governance (PR, Spectral custom rules) |

### 5.6 Contracts with embedded models

When `kind === 'contract'` and `components.schemas` is present, the indexer may **also** emit index entries per schema (derived id: `{path}#{schemaName}`) for the modeling picker.

### 5.7 Spectral (optional, quality layer)

Apiora already uses `@stoplight/spectral-core` + `oas` ruleset for **project** lint (`SpectralRunnerAdapter`).

| Layer | Tool | Purpose |
|-------|------|---------|
| Catalog admission | `swagger-parser` | Structural validity (true/false for index) |
| Governance / style | Spectral `oas` (or customer ruleset) | Warnings and errors per org policy; optional on sync or CI |

Do **not** use Spectral alone as `isValidContract`: it mixes style rules with structure and produces warnings on otherwise parseable documents.

---

## 6. PostgreSQL index (metadata)

Asset **content** stays in Git. PostgreSQL stores metadata and pointers.

### 6.1 Suggested entities

**`git_asset_sources`**

| Column | Description |
|--------|-------------|
| `id` | UUID |
| `scope` | `org` \| `workspace` |
| `workspace_id` | Nullable; set when `scope = workspace` |
| `provider` | `github` \| `gitlab` \| `bitbucket` |
| `repo_url` | Clone URL |
| `default_branch` | e.g. `main` |
| `credentials_ref` | Secret reference (not raw token in DB) |
| `discovery_roots` | JSON array of `{ path, defaultKind? }` |
| `last_sync_commit` | SHA |
| `last_sync_at` | Timestamp |
| `last_sync_status` | `ok` \| `partial` \| `failed` |

**`asset_index_entries`**

| Column | Description |
|--------|-------------|
| `id` | UUID |
| `source_id` | FK `git_asset_sources` |
| `asset_id` | Stable slug within source |
| `kind` | `contract` \| `schema` |
| `spec_family` | `openapi3` \| `swagger2` (from parsed doc) |
| `repo_path` | Path in repo |
| `commit_sha` | Content version |
| `content_sha256` | Hash of canonical content |
| `title` | From `info.title` or schema name / file name |
| `indexed_at` | Timestamp |

Unique constraint example: `(source_id, repo_path, commit_sha)` or logical key `(source_id, asset_id)` with current revision pointer.

### 6.2 Cache

Short-lived in-memory or Redis cache keyed by `(source_id, commit_sha, asset_id)` for picker and `$ref` resolution. No long-term duplicate under `catalog/` on filesystem.

---

## 7. API journey integration

### 7.1 Picker

- `GET /v1/catalog/assets?scope=org|workspace|all&kind=schema|contract&q=...`
- Returns indexed metadata; content loaded on demand from Git at `commit_sha` or from cache.

### 7.2 Insert into project spec

| Mode | Behavior |
|------|----------|
| **Inline** | Merge into `components.schemas` of live `spec.yaml` (current modeling UX) |
| **Reference** | `$ref: apiora://org/{sourceId}/{assetId}` or `apiora://workspace/{workspaceId}/{assetId}` |

Resolution at export / lint: bundle external ref to snapshot indexed at sync time (`TCK-SAG-004` lineage).

Optional traceability extension:

```yaml
x-apiora-origin:
  scope: org
  sourceId: ...
  assetId: payment-core
  commitSha: abc123
```

---

## 8. REST API sketch (V2)

### Org (admin)

| Method | Path | Action |
|--------|------|--------|
| `POST` | `/v1/admin/catalog/sources` | Connect org Git repo + discovery roots |
| `POST` | `/v1/admin/catalog/sources/:id/sync` | Trigger sync |
| `GET` | `/v1/admin/catalog/sources/:id/sync-report` | Last sync stats |
| `GET` | `/v1/catalog/assets` | List org assets (all workspaces) |
| `POST` | `/v1/admin/catalog/assets/:id/publish` | Commit + push (admin token) |

### Workspace

| Method | Path | Action |
|--------|------|--------|
| `POST` | `/v1/workspaces/:wid/catalog/sources` | Connect workspace repo |
| `POST` | `/v1/workspaces/:wid/catalog/sources/:id/sync` | Sync |
| `GET` | `/v1/workspaces/:wid/catalog/assets` | List workspace assets |
| `POST` | `/v1/workspaces/:wid/catalog/assets/:id/publish` | Publish UI → push via workspace technical user |

JWT: admin routes require admin JWT; workspace routes require workspace JWT and `workspace_id` match.

---

## 9. Backend module layout (target)

```text
src/modules/catalog/
  domain/
    use-cases/
      connect-git-source.use-case.ts
      sync-git-source.use-case.ts
      classify-asset-content.use-case.ts
      list-catalog-assets.use-case.ts
      publish-asset.use-case.ts
    ports/
      git-provider.port.ts
      asset-index.port.ts
  infrastructure/
    git/                    # GitHub / GitLab / Bitbucket adapters
    assets/
      asset-classifier.service.ts   # swagger-parser wrapper
      swagger-parser.util.ts
  api/
    controllers/
```

Shared utility (if used from multiple modules):

```text
src/common/utils/openapi-asset-classifier.util.ts
```

**Dependency to add:** `@apidevtools/swagger-parser` in `@apiora/backend` (alongside existing `@stoplight/spectral-core`).

---

## 10. User flows (summary)

### 10.1 Admin: org library

1. Connect org design authority repo + select discovery roots (or accept agent suggestion).
2. Sync → index contracts and schemas.
3. All workspaces see assets in Shared Assets / modeling picker.
4. Admin edits in Apiora UI → publish → Git push on org repo.

### 10.2 Workspace: team library

1. Connect workspace repo + roots.
2. Sync → index scoped to workspace.
3. Users pick assets into projects.
4. User edits → **Publish** → push via workspace technical Git user.

### 10.3 API journey (designer)

1. Open Modeling / Shared Assets.
2. Search org + workspace catalog.
3. Insert schema or reference contract.
4. Live `spec.yaml` updated via Yjs (unchanged collaboration model).

---

## 11. Security and operations

- Store Git credentials in secrets manager; rotate PATs; least privilege (read for sync, write only on publish identities).
- Never send full monorepo contents to external LLM for classification.
- Audit log: connect source, sync, publish, asset id + commit SHA.
- Rate limit sync per source; backoff on provider API limits.

---

## 12. Testing strategy

| Test | Coverage |
|------|----------|
| Unit | `classifyAssetContent` with fixtures: `toto: tata`, minimal OAS3, Swagger 2, valid schema fragment, invalid contract |
| Unit | Wrapper probe document for fragments |
| Integration | swagger-parser on golden files from `test/fixtures/catalog/` |
| E2E | Connect mock Git → sync → list assets → pick into project (scoped workspace JWT) |

---

## 13. Epic / ticket mapping

| Ticket | Topic |
|--------|--------|
| `TCK-SAG-001` | Tables `git_asset_sources`, `asset_index_entries` |
| `TCK-SAG-002` | Connect + sync org source (admin) |
| `TCK-SAG-003` | `AssetClassifierService` + `@apidevtools/swagger-parser` |
| `TCK-SAG-004` | Resolve `apiora://` refs at export/lint |
| New | Workspace source + publish |
| New | Git provider adapters (GitHub, GitLab, Bitbucket) |
| New | Discovery roots UI + sync report |

---

## 14. Decision log

| Decision | Rationale |
|----------|-----------|
| Git = source of truth for shared assets | Customer governance, OSS multi-tenant, no duplicate in `.storage` |
| `swagger-parser` for structural validation | Industry standard; covers OAS2 + OAS3; rejects `toto: tata` |
| Spectral separate from admission | Project lint already uses Spectral; avoid style rules blocking index |
| Discovery roots required | Scalable; avoids scanning thousands of unrelated YAML files |
| No MCP/IA in sync path | Deterministic, auditable, enterprise-friendly |
| Optional IA on onboarding only | Suggests roots; human confirms |

---

## 15. References

- npm: [@apidevtools/swagger-parser](https://www.npmjs.com/package/@apidevtools/swagger-parser)
- Existing lint: `apps/backend/src/infrastructure/lint/spectral-runner.adapter.ts`
- Superseded approach: filesystem-only global catalog (replaced by Git-backed catalog in this document)
- File storage (project specs only): [File Storage](../architecture/04-file-storage.md)
