<!-- markdownlint-disable MD060 -->

# Realtime collaboration

## Index

- V1 objective (Notion-like).
- Yjs, WebSocket, persistence.
- Multi-instance, V2, incidents.

## V1 objective

Two (or more) clients on **the same project**:

- see changes **while typing**, without Save;
- no full reload on every change;
- no 409 conflict on every character.

Product reference: **Notion** (shared document), not "last PUT wins".

**Today (single tab):** Form, Ace, and Swagger already share one in-memory document. See [Studio spec session](./11-studio-spec-session.md). This page is the **multi-client** target (Yjs). The current editor is **Ace**, not Monaco.

## Retained stack

| Component | Role |
|-----------|------|
| **Yjs** | CRDT: merge concurrent edits |
| **WebSocket** | Transport Yjs updates between clients |
| **Hocuspocus** or **y-websocket** | Server behind Nest (`CollaborationModule`) |
| **y-monaco** (frontend) | YAML code editor binding |
| Step forms | Write into the **same** Y.Doc (structure or text per frontend design) |

## Session lifecycle

```mermaid
sequenceDiagram
  participant C as Client
  participant API as Nest HTTP
  participant WS as Yjs WS
  participant FS as spec.yaml
  C->>API: GET /projects/:id/spec
  API->>FS: read
  FS-->>C: initial YAML
  C->>WS: connect + JWT auth
  Note over C,WS: live editing
  WS->>FS: debounced write
  WS-->>C: spec.persisted
  WS-->>C: spec.lint.completed
```

1. Load initial YAML via REST.
2. Initialize Y.Doc and connect WS provider.
3. Edit: immediate sync between clients.
4. Server persists to disk after debounce (e.g. 2 to 5 s idle).
5. Lint worker → `spec.lint.completed` event.

## Room and security

- **Room**: `project:{projectId}` (validate `workspaceId` in authorization).
- **Auth**: workspace JWT in handshake (secure query or first message).
- **Authorization**: `projects.workspace_id === jwt.workspace` before `join`.

**V1**: all members use the **same workspace login**: same edit rights on all projects.

**V2**: each **user** has an account (`workspace_memberships`); Yjs collab between users in the **same** workspace on the same `spec.yaml`.

**V3**: per-**project** rights (read / edit / access requests). See [Roadmap](../product/02-roadmap.md).

## Application events (besides Yjs)

| Event | When | Indicative payload |
|-------|------|-------------------|
| `spec.persisted` | After `spec.yaml` write | `{ projectId, persistedAt }` |
| `spec.lint.completed` | After Spectral lint | `{ projectId, hasErrors }` |

Clients call `GET /lint` for full diagnostics.

## Multi-instance Nest

With several pods:

- **Redis pub/sub** (or Socket.IO adapter) to relay Yjs messages between instances;
- **shared volume** for the same `spec.yaml`;
- same workspace validation on every node.

Single instance in dev: in-memory WS is enough.

## Not the V1 model

| Approach | Why rejected |
|----------|----------------|
| Debounced `PUT /spec` + reload | Latency, UI flash, not Notion-like |
| `baseRevisionId` + 409 per save | Constant visible conflicts |
| Separate `project_step_drafts` | Two sources of truth |

`PUT /spec` may remain for **admin import** or exceptional full replace, not daily editing.

## V2: user accounts (not yet project rights)

- JWT **user** + `workspace_id` (membership).
- All workspace members can edit all workspace projects (like V1, but named).
- Optional **awareness**: cursors, names (Yjs extension).

## V3: roles and permissions (Notion-like)

| Level | Example |
|-------|---------|
| Workspace | owner, member (invite) |
| **Project** | can view, can edit, can admin; **request access** for update |

| Project role | Yjs | HTTP |
|--------------|-----|------|
| viewer | receive only | read-only |
| editor | full sync | write spec |
| project owner | sync + share | manage project access |

Enforce on every Yjs message and HTTP route.

## Failures and recovery

| Incident | Behavior |
|----------|----------|
| WS loss | Exponential reconnect, Yjs resync |
| Disk write failure | Error event, "not persisted" banner, server retry |
| Lint failure | Keep last diagnostics, log, worker retry |
| Pod restart | Clients reconnect; Yjs state rebuilt from file if needed |

If disk persistence fails while Yjs is aligned between clients: clients stay in sync, but **risk of loss** on server restart until write succeeds. Priority: retry persistence + UI alert.

## Load

- CRDT: small messages vs whole file.
- Large YAML: increase persistence debounce; configurable spec size limits.
- Proxy: adapt WS timeouts (`proxy_read_timeout`).
