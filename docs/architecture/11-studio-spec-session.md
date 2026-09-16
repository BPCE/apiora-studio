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
    F[Journey forms]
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
  C -->|immediate applyCodeEditorYaml| E
  S -->|hydrateSessionFromServer| E
  E --> SW
  E --> CE
  E --> FM
  E -->|600 ms debounce, serial queue| D
```

| Surface | When it writes the session | When it reads |
|---------|----------------------------|---------------|
| Form | On every edit (`applyFormExport`) | Hydrate + locked merge |
| Code Editor | On valid YAML (`applyCodeEditorYaml`) | `resolveEditorYaml` (no `x-apiora-*`) |
| Swagger | Never | `resolveSwaggerDoc` (`doc`, or last valid `doc` if the draft is invalid) |
| Disk | Never as SoT | `GET /spec` only to hydrate an empty session |

Invalid YAML in Ace **does not** replace `doc`. Swagger stays on the last valid contract. An empty editor locks an empty export so other tabs cannot resurrect the previous server spec.

## Persist (session vs disk)

Autosave still uses **`PUT /v1/projects/:id/spec`**. The debounce (600 ms) is **PUT-only**. The body is **not** a form rebuild:

1. Take locked `exportYaml` (the pasted/edited contract).
2. Merge studio extensions from `persistedYaml` (`mergeOpenApiWithStudioExtensions`).
3. PUT that YAML. Serial `concatMap` queue so paste + form save cannot last-write-wins.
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

## Code map

| Path | Role |
|------|------|
| `apps/frontend/.../services/project-spec-session.service.ts` | In-memory map + revision |
| `apps/frontend/.../utils/project-spec-session.engine.ts` | Writers, locked merge, Swagger/editor resolve |
| `apps/frontend/.../utils/project-spec-persist.util.ts` | Hydrate helpers, `PUT` body, `resolveSessionPersistYaml` |
| `apps/frontend/.../utils/project-spec-persist.host.ts` | Shared autosave / queue / unload |
| `apps/frontend/.../utils/project-spec-save.queue.ts` | Serial PUTs + `beforeunload` |
| `packages/studio-spec` | Form types, snapshots, export vs persist YAML |

Contract sync e2e: [Frontend e2e](../../apps/frontend/e2e/README.md).

## Related

- [Backend stack and modules](./03-backend-stack-and-modules.md) — `GET`/`PUT /spec`
- [OpenAPI tooling packages](./10-openapi-tooling-packages.md) — `@apiora/studio-spec`
- [Realtime collaboration](./06-realtime-collaboration.md) — Yjs target (multi-client)
- [API implemented](../tracking/backend/02-api-implemented.md) — current frontend wiring
