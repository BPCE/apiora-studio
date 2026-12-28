<!-- markdownlint-disable MD060 -->

# Roadmap V1, V2, and V3

## Index

- Identity and auth by version.
- Product deliverables (spec, collaboration, lint).
- Documentation website (Docusaurus).
- Milestones and non-goals.

## Identity and auth (validated decision)

### V1 (implemented / keep)

| Actor | Model |
|-------|--------|
| **Platform admin** | **Single admin** in **`.env`**: `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`. Hash via `pnpm admin:hash-password`. Login: `POST /v1/admin/auth/login`. **No** `admin_users` table, **no** HTTP bootstrap. |
| **Workspace (team)** | **One tenant** = one `workspaces` row with **shared login + password** (email + hash in DB). Admin creates the workspace and shares credentials. Login: `POST /v1/auth/login` → **workspace** JWT. |
| **Collaboration** | Several people use the **same workspace credentials**; Yjs editing is planned. **No** named user in V1. |

```mermaid
flowchart LR
  ENV[.env ADMIN_*] --> Admin[1 admin]
  Admin --> WS[CRUD workspaces]
  WS --> Creds[team login/password]
  Creds --> JWT[workspace JWT]
  JWT --> Yjs[Yjs project collab]
```

### V2 (next identity version)

Goal: move to **personal accounts** without breaking file + Yjs model.

| Actor | Model |
|-------|--------|
| **Platform admin** | **`admin_users`** table + **one-shot bootstrap** of the first admin (`GET status`, `POST bootstrap`), then normal login. Ability to **add more admins** in DB. |
| **Workspace users** | **`users`** + **`workspace_memberships`** tables. Admin (or owner) **invites / creates users** in a workspace. |
| **Login** | User connects with **their** account, joins **their** workspace, collaborates **live (Yjs)** with **other users in the same workspace** on the **same** `spec.yaml`. |
| **Compatibility** | Keep project/spec/lint routes; gradually replace shared-workspace JWT with **user + workspace_id** JWT. Optional: keep shared workspace login in parallel (product decision). |

```mermaid
flowchart LR
  Boot[Bootstrap 1st admin] --> Admins[admin_users]
  Admins --> Mgmt[workspaces + users]
  U1[User A] --> M1[membership workspace X]
  U2[User B] --> M1
  M1 --> Yjs[Yjs same project]
```

**Deferred to V3**: fine-grained project rights, "request update" flows, Notion-like RBAC.

### V3 (fine-grained governance)

| Topic | Target |
|-------|--------|
| **Permissions** | Per-**user** on **project** (or resource) in a workspace: read, edit, project admin, etc. |
| **UX** | Notion-like: request edit access, targeted sharing, not only "whole workspace edits everything". |
| **Technical** | Enforcement on API + WebSocket (reject Yjs ops without permission); `project_permissions` or equivalent. |

V1 and V2 keep `workspace_id` and file paths so V3 is not blocked.

## V1 product deliverables (excluding auth)

### Projects and contracts

- REST project CRUD in a workspace.
- Creation → minimal `spec.yaml`, immediate export.
- **Yjs + WebSocket** editing, no Save button.
- `GET /projects/:id/spec?format=yaml|json` anytime.
- No "contract completed" status.

### Storage and lint

- Immutable source snapshots with a committed revision per project.
- Conditional saves today. A room coordinator is proposed for collaboration.
- Spectral worker + `GET /projects/:id/lint`.

### M1 realtime collaboration (proposed)

[M1.0 qualification](../validation/realtime-collaboration-m10.md) recovered the development prototype. The [architecture proposal](../architecture/06-realtime-collaboration.md) keeps existing revision and lint ownership. No production transport is enabled.

- The [M1.1 isolated experiment](../validation/collaboration-core-m11.md) tests exact source edits and recoverable conflicts. Production collaboration remains disabled.
- [M1.2a](../validation/collaboration-revision-m12a.md) qualifies isolated revision coordination and REST coexistence.
- [M1.2b](../validation/collaboration-transport-m12b.md) exercises authenticated loopback collaboration with volatile drafts and one process owner. Keep production activation and editor integration blocked pending resource and recovery qualification.
- M1.3 integrates Ace and the six journey steps. M1.4 synchronizes committed diagnostics.
- M1.5 requires independent browsers, real-service failure tests, resource qualification and deployment review before activation.

### V1 non-goals

- Admin bootstrap in DB, multi-admins, `admin_users`.
- Named users in the workspace.
- Per-project permissions (V3).
- Git, SSO, immutable `project_spec_revisions` per save.

## V2 other deliverables (on top of identity)

- Optional awareness (cursors, names).
- `created_by_user_id` on audit / metadata.
- SSO (OIDC) behind `AuthProvider`.
- Redis pub/sub for multi-instance WS.
- Optional spec revision history.

## Documentation website (planned)

Publish the monorepo markdown (`docs/`) as a **public Docusaurus site** for contributors and the open-source community.

| Topic | Target |
|-------|--------|
| **Generator** | [Docusaurus](https://docusaurus.io/) (static site from `docs/`) |
| **Content** | Product, architecture, guides, and tracking docs already in the repo (English) |
| **Landing entry point** | Clickable link on the **product landing** (`@apiora/frontend`): header, footer, or open-source section → docs site |
| **Deployment** | CI build + host on a public URL (subpath or `docs.apiora.*` subdomain, TBD) |
| **Scope** | Read-only documentation; not a substitute for in-app help |
| **App** | `@apiora/docs` in `apps/docs/` (shipped); see [Docusaurus](../guides/07-docusaurus.md) |

**Out of scope for this milestone:** in-app contextual help, versioned docs per API release (can follow later).

## V3 governance deliverables

- Project RBAC: viewer / editor / owner (or Notion-like granularity).
- Access requests, read-only sharing on a project.
- Server enforcement on HTTP and Yjs.

## Progressive rollout

```mermaid
flowchart LR
  V1[V1: admin .env + shared workspace creds]
  V2[V2: admin_users + users + memberships]
  V3[V3: per-project rights]
  V1 --> V2
  V2 --> V3
```

## Milestones

**V1**

1. Admin `.env` + workspaces + workspace JWT.
2. Revisioned source and lint, followed by the proposed M1 collaboration work.
3. OAS tools, catalogs (by priority).
4. **Docusaurus** docs site from `docs/` (`pnpm docs:dev`), linked from the product landing (deploy URL TBD).

**V2**

1. `admin_users` + bootstrap.
2. `users` + `workspace_memberships`.
3. User login, named Yjs collaboration.
4. Deprecate shared workspace login (if product validates).

**V3**

1. Project permission model.
2. Sharing / request UI.
3. WS + API enforcement.

## Editor performance engineering

P2.2 measured a reduction in repeated local YAML checks during rapid typing. The [interaction audit](../validation/angular-performance-audit.md#p22-editor-interactions) records the review candidate and its trade-offs. The candidate passed the [default regression gate](../validation/functional-regression.md#p22-editor-interaction-candidate). Keep the 20,000-line and 500,000 UTF-16 code-unit limits.

### P2.3 memory and lifecycle

The [memory audit](../validation/angular-performance-audit.md#p23-memory-and-lifecycle) supports guards against late Ace initialization in both project and standalone editors. The [functional gate](../validation/functional-regression.md#p23-lifecycle-regression) passed in series. Repeated visits showed bounded preview retention in the measured sessions. Distinct-project caches still grow until logout.

### P3 final qualification

The [final report](../validation/performance-engineering-final-report.md) closes the program with known limitations. Production builds, real services, admission and recovery, editor interactions and lifecycle checks passed within the local test profile.

- **Completed** — source preservation, atomic imports, bounded promotion recovery, reduced YAML work, earlier previews, smaller initial assets, responsive typing and late Ace cleanup.
- **Deferred** — production capacity testing, promotion drain time, large preview stalls and distinct-project cache growth. Protect unsaved drafts and pending writes in any future eviction policy.
- **Rejected for this scope** — higher admission limits, mandatory timing gates, Web Workers, virtualization, replacing Ace, Swagger or Spectral, persistence redesign and speculative refactoring. Current evidence does not justify their cost.

Release versioning remains a separate product decision.
