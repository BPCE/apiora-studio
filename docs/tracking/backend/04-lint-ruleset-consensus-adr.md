# ADR 04: Lint module, ruleset catalogue, and collaborative consensus

| Field | Value |
|-------|-------|
| **Status** | **Proposed** (awaiting PO validation) |
| **Date** | 2026-06-20 |
| **Authors** | Engineering + PO review |
| **Supersedes (partially)** | [03-lint-spectral-design](./03-lint-spectral-design.md) for target architecture only. Current V1 implementation remains valid until migration. |

---

## Context

Today, Spectral lint lives inside `modules/project/`:

- Triggered after `PUT /spec` via an in-memory scheduler.
- One global ruleset (`APIORA_RULESET_PATH`, platform default).
- Cache in `project_lint_state` (PostgreSQL).
- `GET /v1/projects/:projectId/lint` reads the cache.

Product direction (PO):

1. **Admin** manages a catalogue of rulesets (WYSIWYG editor and/or Bitbucket import later).
2. **Studio user** picks a ruleset per project, or keeps the platform default.
3. **Real-time editing**: everyone on the same contract uses the **same** active ruleset.
4. **Ruleset change** requires **collaborative consensus** (not a silent local toggle).
5. **SSO + roles** (later): only specific roles can propose or impose a ruleset change; readers are notified only.

The current coupling to `project` does not scale to this model. A dedicated lint capability, a ruleset catalogue, a job queue, and a collaboration protocol are required **before** implementing the full product flow.

---

## Decision (architecture)

### 1. Separate Nest modules

| Module | Responsibility |
|--------|----------------|
| **`ruleset`** | Admin catalogue: CRUD rulesets, revisions, storage of YAML on disk, future Bitbucket sync. |
| **`lint`** | Schedule and run Spectral, invalidate cache, persist diagnostics, expose lint HTTP API. |
| **`project`** | Project metadata, spec file read/write, `activeRulesetId` reference. **No** lint orchestration. |
| **`collaboration`** (later) | Yjs sessions, ruleset change proposals, votes, WebSocket events. |

Keep **`infrastructure/lint/`** as the technical Spectral adapter (`SpectralRunnerPort` → `@apiora/oas-spectral`).

### 2. Background jobs: Redis + BullMQ

Replace the in-process `ProjectLintScheduler` with a **`LintProjectJob`** queue:

```typescript
{
  projectId: string;
  workspaceId: string;
  rulesetRevisionId: string;
  trigger: 'spec-save' | 'ruleset-change' | 'manual';
  specGeneration?: string; // optional: drop stale jobs
}
```

Rules:

- At most one **active** lint job per `projectId` (new job replaces or supersedes stale work).
- Retries on Spectral failure; keep last good cache on hard failure.
- Emit `lint.completed` (WebSocket when collaboration exists; polling until then).

### 3. Data model (target)

```
rulesets_global
  id, name, slug, source (builtin | wysiwyg | bitbucket), default_revision_id

ruleset_revisions
  id, ruleset_id, version, storage_key, published_at

projects
  active_ruleset_id (nullable → platform builtin default)
  pending_ruleset_proposal_id (nullable, while vote in progress)

project_lint_state
  project_id, ruleset_id, ruleset_revision_id, diagnostics, linted_at, has_errors

ruleset_change_proposals
  id, project_id, proposed_ruleset_id, proposed_by, status, created_at, resolved_at

ruleset_change_votes
  proposal_id, voter_id, vote (accept | reject)
```

`project_lint_state.ruleset_id` already exists in schema; wire it to the active revision used for the run.

### 4. HTTP API (target, high level)

**Admin (existing admin JWT):**

- `GET/POST /v1/rulesets/global`
- `POST /v1/rulesets/global/:id/revisions`

**Workspace (studio):**

- `GET /v1/projects/:id/lint` (unchanged path; served by `lint` module)
- `PATCH /v1/projects/:id` with `activeRulesetId` only after consensus (or admin override)
- `POST /v1/projects/:id/ruleset-change-proposals` (propose)
- `POST /v1/projects/:id/ruleset-change-proposals/:id/vote` (accept | reject)

Exact route names can change; tenant isolation via workspace JWT is mandatory.

---

## Decision (consensus rules)

**Proposal for PO validation.**

### Core rule

A ruleset change is **applied** only if:

1. Every **connected editor with vote rights** has voted **accept**.
2. **No** editor with vote rights has voted **reject**.

If **one** authorized voter rejects → **no change**. The project keeps the current `activeRulesetId`. The proposer is notified who rejected.

### Who participates

| Role (target SSO) | Can propose | Can vote | Reject blocks change |
|-------------------|-------------|----------|----------------------|
| **Reader** | No | No | No (notified only) |
| **Editor** | Yes | Yes | Yes |
| **Lint admin / Workspace admin** | Yes | Yes | Yes (see override below) |

Until SSO exists: treat all workspace JWT users as **Editor** (single shared credential).

### Solo editor

If only **one** editor with vote rights is connected when the proposal is made, their **accept** alone is enough (no other voters required).

### Quorum: connected editors only

Only editors **present in the collaboration session** when the proposal is opened count toward the vote.

Editors who join **after** the proposal see the pending vote and can still accept or reject.

Editors who **disconnect** before voting: see open questions below.

### While a proposal is pending

- `activeRulesetId` does **not** change.
- Lint continues to run against the **current** ruleset.
- New proposals on the same project are rejected until the current one is resolved (accepted, rejected, or expired).

### After acceptance

1. Update `projects.activeRulesetId`.
2. Invalidate `project_lint_state` (`markPending`).
3. Enqueue `LintProjectJob`.
4. Broadcast `ruleset.change.applied` to the session.
5. Broadcast `lint.completed` when the job finishes.

### After rejection

1. Close proposal as `rejected`.
2. Broadcast `ruleset.change.rejected` with voter identity.
3. Notify the proposer.

---

## Open questions for PO

These items need an explicit PO choice before implementation of collaboration.

| # | Question | Option A | Option B | **Engineering recommendation** |
|---|----------|----------|----------|--------------------------------|
| 1 | Editor disconnects before voting | Proposal stays open until they reconnect | After timeout, treat as no vote (blocks acceptance) | **B** with timeout (e.g. 15 min), then auto-reject or cancel proposal |
| 2 | Timeout with no full quorum | Auto-reject | Auto-cancel (silent) | **Auto-reject** and notify proposer |
| 3 | Lint admin override | Admin can apply ruleset without vote | Admin votes like everyone else | **Override allowed** for `lint_admin` and `workspace_admin` only (SSO phase) |
| 4 | Reader notification | Toast + linter panel banner | Email / push (later) | **In-app only** for V1 collaboration |
| 5 | Default ruleset | Nullable `activeRulesetId` = platform builtin | Explicit FK to a `rulesets_global` row | **Explicit builtin row** in catalogue (clearer for admin UI) |

---

## WebSocket events (collaboration phase)

| Event | Payload (sketch) |
|-------|------------------|
| `ruleset.change.proposed` | `{ proposalId, rulesetId, rulesetName, proposedBy }` |
| `ruleset.change.vote` | `{ proposalId, voterId, vote }` |
| `ruleset.change.accepted` | `{ proposalId, rulesetId }` |
| `ruleset.change.rejected` | `{ proposalId, rejectedBy }` |
| `lint.completed` | `{ projectId, lintedAt, hasErrors, summary }` |

---

## Migration phases (no big-bang)

| Phase | Scope | Product visible change |
|-------|--------|------------------------|
| **1** | Extract `modules/lint`, BullMQ, `SpecSavedEvent` from `project` | None (same API) |
| **2** | `modules/ruleset` admin catalogue + `activeRulesetId` on projects | Admin can upload rulesets; studio picker |
| **3** | Per-project ruleset in lint worker | Linter uses selected ruleset |
| **4** | `collaboration` proposals + votes + WebSocket | Consensus UI |
| **5** | SSO roles + admin override | Role-based propose / vote / override |

**Do not start Phase 4 until Phase 1–3 are stable.**

---

## Consequences

### Positive

- Clear bounded contexts aligned with PO roadmap.
- Horizontal scale via BullMQ workers.
- Ruleset catalogue reusable (Bitbucket, WYSIWYG) without touching project CRUD.
- Consensus rules explicit and testable.

### Negative / cost

- More modules, migrations, and e2e coverage.
- Redis dependency in all environments (local Docker Compose).
- Temporary duplication during migration (old scheduler vs queue).

### Out of scope for this ADR

- Yjs document sync implementation details.
- Bitbucket webhook design.
- WYSIWYG ruleset editor UX.

---

## PO sign-off checklist

- [ ] Consensus rule: unanimous accept from connected editors with vote rights; one reject blocks.
- [ ] Readers: notify only, no vote.
- [ ] Solo connected editor: self-accept is sufficient.
- [ ] Open question 1 (disconnect): ___
- [ ] Open question 2 (timeout): ___
- [ ] Open question 3 (admin override): ___
- [ ] Open question 4 (reader notification): ___
- [ ] Open question 5 (default ruleset): ___
- [ ] Approved to proceed with **Phase 1** (lint module extraction + BullMQ) after checklist complete.

---

## References

- Current implementation: [03-lint-spectral-design](./03-lint-spectral-design.md)
- Lint engine migration: [ADR 05: Vacuum](./05-adr-vacuum-lint-engine.md)
- Backend roadmap: `apps/backend/docs/07-backend-roadmap.md`
- Planned admin routes: `apps/backend/docs/03-api-auth-workspace.md`
