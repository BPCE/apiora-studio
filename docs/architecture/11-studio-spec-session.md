<!-- markdownlint-disable MD060 -->

# Studio spec session

How the Angular journey keeps Form, Code Editor, and Swagger on one OpenAPI document **in a single tab**, before Yjs.

`@apiora/studio-spec` still owns parse/build and `x-apiora-*` extensions. The live source of truth for an open project is **`ProjectSpecSessionService`**, not the form, Ace, Swagger, or `spec.yaml` on disk.

## Why this exists

Yjs solves **multi-client** CRDT sync. It does not fix several independent copies of the same contract in one browser tab. Until collaboration ships, the studio uses an in-memory session as the single document.

Product target remains [Realtime collaboration](./06-realtime-collaboration.md). This page is **shipped today**.

## Session entry

`ProjectSpecSessionService` stores one entry per `projectId`, written atomically:

| Field | Role |
|-------|------|
| `doc` | Canonical OpenAPI object (never contains `x-apiora-*`) |
| `exportYaml` | User-facing YAML (dump/patch of `doc`) |
| `persistedYaml` | Same contract plus studio extensions (`x-apiora-*`) |
| `exportLocked` | Paste, YAML edit, or clear: form patches merge in; tab switches must not resurrect disk |
| `origin` | Last writer: `form` \| `code` \| `server` |
| `revision` | Cheap cache key for workspace hydration |

Form, Ace, and Swagger are **projections** of this entry.

## Writers and readers

```mermaid
flowchart LR
  subgraph writers [Writers]
    F[Other journey forms]
    M[Modeling projection]
    C[Ace Code Editor]
    S[GET /spec hydrate]
  end
  subgraph sot [Session]
    E[doc + exportYaml + persistedYaml]
  end
  subgraph readers [Readers]
    SW[Swagger preview]
    CE[Code tab]
    FM[Step forms]
    D[PUT /spec]
  end
  F -->|immediate applyFormExport| E
  M -->|targeted AST transaction| E
  C -->|immediate applyCodeEditorYaml| E
  S -->|hydrateSessionFromServer| E
  E --> SW
  E --> CE
  E --> FM
  E -->|bounded scheduling, serial queue| D
```

| Surface | When it writes the session | When it reads |
|---------|----------------------------|---------------|
| Other forms | On every edit (`applyFormExport`) | Hydrate + locked merge |
| Modeling | Targeted native AST mutation with atomic local-draft identity | Native schema projection |
| Code Editor | On valid YAML (`applyCodeEditorYaml`) | `resolveEditorYaml` (no `x-apiora-*`) |
| Swagger | Never | `resolveSwaggerDoc` (`doc`, or last valid `doc` if the draft is invalid) |
| Disk | Never as SoT | `GET /spec` only to hydrate an empty session |

Invalid YAML in Ace **does not** replace `doc`. Swagger stays on the last valid contract. An empty editor locks an empty export so other tabs cannot resurrect the previous server spec.

## Persist (session vs disk)

Here “disk” means the last committed source. PostgreSQL owns the revision pointer and S3 holds the immutable bytes. The session field `persistedYaml` is a save candidate. Only a matching server acknowledgement establishes its committed identity.

Autosave still uses **`PUT /v1/projects/:id/spec`**. Debounce or coalescing schedules persistence independently of local editing. The body is **not** a form rebuild:

1. Take locked `exportYaml` (the pasted/edited contract).
2. Merge studio extensions from `persistedYaml` (`mergeOpenApiWithStudioExtensions`).
3. Serialize PUTs with `concatMap`. For revisioned saves retain `If-Match`, content and `saveRequestId` across ambiguous retries. A stale base blocks further writes.
4. Set `lastPersistedYaml` only after a successful PUT.
5. `beforeunload` warns if a save is in flight or the session is ahead of disk.

Do **not** GET + merge from disk on save: that resurrects the previous `spec.yaml` after a Code Editor paste.

`@apiora/studio-spec` helpers (`loadSpecSnapshotsFromYaml`, `buildProjectPersistedYaml`, `buildProjectExportYaml`) remain the parse/build layer for hydrate and for form export **into** the session. They are not the live document.

## Journey pages

The six steps (Info, Needs, Paths, Modeling, Security, Endpoints) share `createProjectSpecPersistHost`:

- live session write on form change;
- autosave filtered on session persist YAML, not a stubby dump;
- serial persist + unload guard.

Security updates `components.securitySchemes` **before** `applyFormExport`.

## Modeling native mutations and save lifecycle

The framework-independent `modeling-yaml-*` layer in `@apiora/studio-spec` owns
native node patching, insertion, reorder and alias safety. Forms propose changes
only for the selected schema; unsupported neighboring native nodes never pass
through an exhaustive form rebuild. The canonical session remains authoritative.

One lazily constructed AST is retained for the active Modeling draft, keyed by
session entry identity, not backend ETag. Transactions use an isolated copy and
publish AST/document/export/persisted YAML atomically. External writers invalidate
it; failure/no-op leaves it unchanged; project switching/teardown evicts it. The
root service imports only AST types, keeping YAML construction in the lazy feature.

Modeling opts into a common 600 ms quiet / 2,500 ms maximum scheduling window for
form changes, Code Editor and drops. This feeds the existing serial queue; other
journey pages keep their existing debounce. Navigation flushes and awaits the
queue, then warns on failure/stall. Export flushes but downloads the current local
contract independently of network success. A retained acknowledgement marker
keeps dirty drafts distinguishable after page recreation. Browser unload warns;
it does not promise that asynchronous persistence or crash recovery will succeed.

See the [engineering validation](../validation/modeling-architecture-consolidation.md)
for invalidation rules, exact-byte inverses, performance/memory tradeoffs and known
full-suite lint-fixture failures. The backend lint pipeline is unchanged.

## Code map

| Path | Role |
|------|------|
| `apps/frontend/.../services/project-spec-session.service.ts` | In-memory map + revision |
| `apps/frontend/.../utils/project-spec-session.engine.ts` | Writers, locked merge, Swagger/editor resolve |
| `apps/frontend/.../utils/project-spec-persist.util.ts` | Hydrate helpers, `PUT` body, `resolveSessionPersistYaml` |
| `apps/frontend/.../utils/project-spec-persist.host.ts` | Shared autosave / queue / unload |
| `apps/frontend/.../utils/project-spec-save.queue.ts` | Serial PUTs + `beforeunload` |
| `packages/studio-spec` | Form types, snapshots, export vs persist YAML |

Contract sync e2e: [Frontend e2e](https://github.com/BPCE/apiora-studio/blob/main/apps/frontend/e2e/README.md).

## Related

- [Backend stack and modules](./03-backend-stack-and-modules.md) — `GET`/`PUT /spec`
- [OpenAPI tooling packages](./10-openapi-tooling-packages.md) — `@apiora/studio-spec`
- [Realtime collaboration](./06-realtime-collaboration.md) — Yjs target (multi-client)
- [API implemented](../tracking/backend/02-api-implemented.md) — current frontend wiring
