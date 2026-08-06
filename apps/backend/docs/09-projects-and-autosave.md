# Projects And Autosave (legacy)

> **Obsolete.** This document described `project_step_drafts` and per-step HTTP autosave. The **target V1** is documented in **[08-projects-and-spec.md](./08-projects-and-spec.md)** and [../../../docs/architecture/06-realtime-collaboration.md](../../../docs/architecture/06-realtime-collaboration.md).
>
> Summary of the change:
>
> - One `spec.yaml` per project on disk.
> - Real-time editing via **Yjs + WebSocket** (Notion-like), not `PATCH .../steps/:step`.
> - Background Spectral lint on the file.
> - No contract « finished » status; export anytime via `GET /spec`.
>
> The current codebase may still implement the legacy model until migration milestones in [07-backend-roadmap.md](./07-backend-roadmap.md) are complete.
