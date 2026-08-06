# Business journey (non-technical)

This document describes Apiora for business teams, aligned with the retained V1 architecture (Notion-like editing, export anytime, no "contract completed" status).

## Simple vision

Apiora is a studio to **design REST APIs** as an **OpenAPI contract**:

- a **platform administrator** creates **workspaces** and gives credentials to the team;
- the **team** signs in, creates **projects**, edits the contract **live** (several people can work at once);
- the **contract can be downloaded** (YAML or JSON) **at any time**, even with only a title;
- an **automatic quality check** (linter) reports issues during design.

There is **no** Save button and no step to "mark the contract as finished".

## Stack (plain language)

| Piece | Role |
|-------|------|
| Angular | Web interface |
| NestJS | API and collaboration |
| PostgreSQL | Project list, accounts, linter results |
| Server files | Each project's OpenAPI contract |
| Realtime | Sync like Notion when several people edit |

## End-to-end journey

1. The technical team configures the **platform admin** (`.env` file, no bootstrap screen in V1).
2. The admin signs in, creates a workspace, and shares login + password with the team.
3. The team signs in and reaches the hub.
4. Someone creates a **new project**: a **first contract** is generated automatically.
5. The team progresses through Info, Needs, Paths, etc. (guided screens), or the code editor.
6. Changes appear **live** for others connected on the same project.
7. The linter runs **in the background** and shows issues in a dedicated panel.
8. Anytime: **download** the contract as YAML or JSON.

## Workspace creation (admin)

```mermaid
sequenceDiagram
  participant Admin
  participant UI as Web app
  participant API as Apiora server
  Admin->>UI: Create workspace
  UI->>API: Register workspace
  API-->>Admin: Credentials to share with team
```

## Team sign-in

In V1, **the whole team shares the same workspace login** (team account).

```mermaid
sequenceDiagram
  participant User as Team member
  participant UI as Web app
  participant API as Apiora server
  User->>UI: Workspace login + password
  UI->>API: Verify
  API-->>UI: Access to hub
```

## Project creation

```mermaid
sequenceDiagram
  participant User
  participant UI as Web app
  participant API as Apiora server
  User->>UI: New project + name
  UI->>API: Create
  API-->>UI: Project ready with minimal contract
  UI-->>User: Info screen (or resume journey)
```

The system immediately creates a **contract file** with at least the title. It is **already exportable**.

## Step-by-step design (screens)

Screens **Info, Needs, Paths, Modeling, Security, Endpoints** are **views** on the **same contract**, not separate documents.

- **Info**: API name, version, description, servers.
- **Needs**: business needs (may live in a contract extension).
- **Paths**: main routes.
- **Modeling**: data structures.
- **Security**: authentication and authorization.
- **Endpoints**: operation details.

You can **switch screens freely**; nothing forces you to "finish" a step before exporting.

## Working together (like Notion)

If two people open the **same project**:

- when one edits a field or text, the other **sees the update without reloading**;
- there is no Save button: server persistence happens **automatically** in the background.

## Quality (linter)

- Quality rules (Spectral) are defined by the platform administrator.
- The server **re-reads the contract regularly** and updates the problem list.
- The UI shows an **Errors / Warnings** panel (like a code editor).

You do not need to click "Check" for a first result (updates after each automatic save).

## Export

Anytime, from any project screen:

- download the contract as **YAML** or **JSON**;
- even if the contract only contains the title so far.

## Identity versions (reminder)

| Version | Admin | Team |
|---------|-------|------|
| **V1** | One admin in `.env` (technical config) | Same workspace login for the whole team |
| **V2** | Admins in DB + bootstrap | **User** accounts in the workspace, live collab between users |
| **V3** | same | Per-**project** rights (sharing, edit requests, Notion-like) |

## Not in V1

- Admin bootstrap in DB, multiple platform admins.
- Individual accounts per person in the workspace (V2).
- Fine-grained project permissions (V3).
- GitHub / GitLab connection (out of scope).
- "Published / completed contract" status (removed from target product).

## Short glossary

| Term | Meaning |
|------|---------|
| Workspace | A team's workspace (data isolated from other teams) |
| Project | An API being designed |
| Contract / spec | OpenAPI file describing the API |
| Linter | Tool that lists quality issues in the contract |
