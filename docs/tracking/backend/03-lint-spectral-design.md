# Spectral lint design

> **Note:** Target architecture for rulesets, module extraction, BullMQ, and collaborative consensus is in **[ADR 04](./04-lint-ruleset-consensus-adr.md)** (Proposed, PO review). Engine migration (Spectral → Vacuum) is in **[ADR 05](./05-adr-vacuum-lint-engine.md)** (Proposed). This document describes the **current V1 Spectral implementation**.

> Continuity document: decisions and coding order to resume work without chat history.  
> Current API state: [API Implemented](./02-api-implemented.md). Checkboxes: [V1 Roadmap](./01-v1-roadmap.md) section 3.

---

## V1 objective

After each **write** to `spec.yaml`, run Spectral **in the background**, store the result in PostgreSQL, expose **`GET /v1/projects/:projectId/lint`** (cache read only).

`PUT /spec` (already implemented) must **not** wait for lint to finish.

---

## Target flow

```mermaid
sequenceDiagram
  participant Client
  participant API as Nest HTTP
  participant FS as spec.yaml
  participant W as Lint worker
  participant PG as project_lint_state

  Client->>API: PUT /projects/:id/spec
  API->>FS: write
  API-->>Client: 200 OK
  API->>W: schedule lint (async)
  W->>FS: spectral on file path
  W->>PG: upsert diagnostics
  Client->>API: GET /projects/:id/lint
  API->>PG: read
  API-->>Client: hasErrors + diagnostics
```

Later (Yjs): same hook after **debounced persist** to `spec.yaml`, then WS event `spec.lint.completed`.

---

## Worker triggers

| Event | Implementation priority |
|-------|-------------------------|
| End of `SaveProjectSpecUseCase` (`PUT /spec`) | **V1 - first** |
| End of Yjs persist → `spec.yaml` | V1+ (CollaborationModule) |
| `POST /projects` (initial skeleton) | Optional |

No lint on every keystroke.

---

## PostgreSQL table `project_lint_state`

Reference: [PostgreSQL schema](../../architecture/05-postgresql-schema.md) section 5.5.

| Column | Type | Notes |
|--------|------|--------|
| `project_id` | UUID | PK, FK → `projects`, ON DELETE CASCADE |
| `linted_at` | TIMESTAMPTZ | |
| `has_errors` | BOOLEAN | true if at least one `error` diagnostic |
| `diagnostics` | JSONB | normalized Apiora list |
| `ruleset_id` | UUID | nullable; V1 minimal can leave `null` |

**No** YAML storage in the database.

---

## `GET /lint` contract

Reference: [shared contracts guide](../../guides/04-shared-contracts.md), [@apiora/contracts](https://github.com/BPCE/apiora-studio/blob/main/packages/contracts/README.md).

```json
{
  "lintedAt": "2026-05-20T10:00:00Z",
  "hasErrors": true,
  "summary": { "error": 1, "warn": 2, "info": 0 },
  "diagnostics": [
    {
      "severity": "error",
      "code": "operation-operationId",
      "path": "#/paths/~1payments/get",
      "message": "Operation must have \"operationId\"."
    }
  ]
}
```

Decision if never linted:

- `404` + message, or
- `200` with `diagnostics: []`, `hasErrors: false`, `lintedAt: null`

V1 recommendation: **200 with empty state** after project create, then filled on first async lint.

---

## Spectral execution

**File path:** same key as the rest of the project module:

```text
{APIORA_STORAGE_ROOT}/w/{workspaceId}/projects/{projectId}/spec.yaml
```

**V1 minimal (recommended for first PR):**

- One **default** ruleset versioned in the repo (e.g. `apps/backend/rulesets/default-oas.yaml` or Spectral OAS preset).
- No admin rulesets CRUD in the first iteration.

**Full V1 (product doc):**

- Catalogue `rulesets_global` + `projects.active_ruleset_id`
- Spectral with `-r <ruleset_path>`

**Technique:**

- Option A: CLI `@stoplight/spectral-cli lint <path> -f json`
- Option B: `@stoplight/spectral-core` in Node (avoid subprocess)

Parse output → map to `ProjectLintDiagnosticModel[]` (severity, code, path, message, line/column if available).

---

## Nest architecture (hexagonal, like `project`)

```text
modules/project/   (or modules/lint/ if separate module)
  domain/
    ports/project-lint.port.ts
    use-cases/
      get-project-lint.use-case.ts      # read cache
      run-project-lint.use-case.ts      # spectral + upsert
    models/
  spi/adapters/project-lint.adapter.ts
  api/
    GET :projectId/lint
```

**Post spec-write hook:**

- In `SaveProjectSpecUseCase`: after `storagePort.writeText`, call a `ProjectLintScheduler` (interface) **without await** on the HTTP request.
- V1 implementation: `setImmediate` / `EventEmitter` / small in-memory queue.
- Multi-pods later: BullMQ + Redis.

**Debounce / cancellation:**

- If several rapid `PUT`s on the same `projectId`, keep only one lint "in flight" (`Map projectId → AbortController` or ignore stale jobs by version/timestamp).

---

## Worker errors

| Case | Behaviour |
|------|-----------|
| Invalid YAML | Already rejected on `PUT`; no lint |
| Spectral crash | Keep **last** cache; log; optional retry |
| Missing file | Do not lint; log |
| Timeout | Same as crash |

---

## Tests

| Type | What |
|------|------|
| Unit | `RunProjectLintUseCase` with mocked Spectral or JSON fixture |
| Unit | `GetProjectLintUseCase` read cache |
| E2E | `PUT /spec` with intentionally bad spec → wait/poll `GET /lint` → `hasErrors: true` |

Real Spectral in e2e: acceptable if CLI installed in CI; otherwise mock `SpectralRunnerPort`.

---

## Scalability, memory, and architecture choices

### Verdict

| Question | Answer |
|----------|--------|
| Scalable for V1 (internal studio, small teams, 1 pod)? | **Yes** |
| Scalable "very high load" with in-memory queue only? | **No**: plan Redis/Bull + worker(s) + shared storage |
| Inevitable memory leaks? | **No**, if safeguards below are respected |
| Good product approach for Apiora? | **Yes**: async lint + PG cache, consistent with `spec.yaml` + `PUT` / Yjs |

Not fragile by nature: scaling is by **implementation** (debounce, bounded queue, multi-pods), not by changing the "file + worker + `GET /lint`" model.

### Scalability

**V1 fit**: small teams, typical OpenAPI spec sizes, one or few pods, local `.storage`.

**Real bottlenecks** (Spectral + files, not the worker pattern):

| Factor | Impact |
|--------|--------|
| CPU | Each lint = parse + rules; many parallel `PUT`s = spikes |
| Subprocess (CLI) | Heavier than in-process lib, but isolated process |
| Disk | Local `.storage` OK on **one** node; multi-pods → shared volume or S3 |
| Multiple API instances | In-memory queue **per pod** = duplicate or inconsistent jobs → **BullMQ + Redis** |

**Planned evolution**:

```text
V1     : hook after PUT → in-process scheduler + debounce per projectId
V1.5   : BullMQ + Redis, dedicated worker (or limited pool)
V2     : shared storage (NFS/S3), rulesets catalogue, rate limit per workspace
```

Redis not required for the **first PR** if a single pod is enough in dev / staging.

### Memory and leaks

**Avoidable** risks with disciplined implementation:

| Risk | Mandatory V1 mitigation |
|------|-------------------------|
| Unbounded queue | **Debounce** + at most **1 active lint per `projectId`**; ignore stale jobs |
| Growing `Map<projectId, …>` | `delete` in `finally` after each job |
| Zombie Spectral subprocesses | **Timeout** (e.g. 30 s), explicit `kill` / cleanup |
| Huge diagnostics in RAM | Persist to PG then **do not** keep history in global memory |
| Duplicate listeners | **Singleton** Nest scheduler (module), no `on()` per HTTP request |

What would be problematic: Spectral **inside** the `PUT /spec` request without concurrency limits, or a job map without expiration.

### Rejected alternatives (reminder)

| Approach | Why not as main flow |
|----------|----------------------|
| Sync lint in `PUT /spec` | Latency, timeouts, bad UX |
| Lint only on `GET /lint` | Unpredictable read-side load |
| Spectral in the browser | Misaligned rules, no team cache |
| Lint microservice from V1 | Over-engineering before load proof |

### Code review safeguards (checklist)

- [ ] Debounce / deduplication per `projectId` in `ProjectLintScheduler`
- [ ] Timeout + subprocess or Spectral runner cleanup
- [ ] No unbounded global diagnostics cache (PG = source for `GET /lint`)
- [ ] Document V1 limit: **1 pod** or shared storage required for multi-replica
- [ ] Issue / todo V1.5: BullMQ if multi-instance deployment

---

## Coding order (implementation checklist)

1. [ ] Drizzle schema + migration `project_lint_state`
2. [ ] `ProjectLintPort` + Drizzle adapter
3. [ ] `RunProjectLintUseCase` + Spectral runner (default ruleset)
4. [ ] `ProjectLintScheduler` + hook from `SaveProjectSpecUseCase`
5. [ ] `GetProjectLintUseCase` + DTO + `GET /lint` controller
6. [ ] Exception filter if needed (lint not found → see decision above)
7. [ ] Bruno `get-project-lint.bru` (+ optional poll after `put-project-spec`)
8. [ ] Check section 3 in [V1 Roadmap](./01-v1-roadmap.md) + update [API Implemented](./02-api-implemented.md)

---

## Frontend (reminder, not coded)

- Do not call Spectral from the browser in V1.
- Show Problems panel from `GET /lint`.
- After debounced `PUT` or `spec.lint.completed` event, refresh `GET /lint`.

---

## Related documentation

- [Features and flows](../../product/03-features-and-flows.md) (lint section)
- [Realtime collaboration](../../architecture/06-realtime-collaboration.md) (events)
- [Data and Drizzle](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/docs/04-data-and-drizzle.md) (`project_lint_state`)
- [Projects, spec, and lint](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/docs/08-projects-and-spec.md) (`GetProjectLintUseCase`)
