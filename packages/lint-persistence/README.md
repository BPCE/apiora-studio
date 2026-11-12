# @apiora/lint-persistence

PostgreSQL persistence for durable lint jobs, spec revisions, and the ruleset catalogue. Callers pass a Drizzle transaction. This package does not run Spectral and does not authorize the project.

Node only. Used by `@apiora/backend` and `@apiora/linter`.

| Package | Role |
|---------|------|
| `@apiora/lint-storage` | Immutable S3 objects referenced by these rows |
| **`@apiora/lint-persistence`** | **This package:** jobs, leases, publication, and Drizzle tables |
| `@apiora/linter` | Claims jobs and publishes the analysis |

## What `@apiora/lint-persistence` provides

The root entry exports the job port and the catalogue lock:

- `LintJobPort`, `LintJobAdapter`, and `requestLintInTransaction`
- `ShadowAnalysis`, `ImmutableLintInput`, and the primary and shadow job ports
- `LINT_PROTOCOL_VERSION`, `STUDIO_POLICY_ID`, and `SHADOW_ENGINE_ID_PATTERN`
- `lockCatalogue` and `effectiveVersionSql`

`@apiora/lint-persistence/schema` exports the Drizzle tables (`lintJobsTable`, `projectsTable`, `rulesetVersionsTable`, and the other catalogue tables). Apps re-export those tables from their own schema modules.

## Install (monorepo)

```json
{
  "dependencies": {
    "@apiora/lint-persistence": "workspace:*"
  }
}
```

Build `@apiora/lint-storage` and `@apiora/oas-diagnostics` first, then:

```bash
pnpm --filter @apiora/lint-persistence build
```

## Usage

```ts
import { LintJobAdapter } from '@apiora/lint-persistence';
import { lintJobsTable } from '@apiora/lint-persistence/schema';
```

`LintJobAdapter` implements request, claim, lease renewal, expiry recovery, and publication. Publication writes the diagnostics only while the lease still matches.

## Scripts

| Script | Action |
|--------|--------|
| `pnpm build` | Build `dist/` (ESM + CJS + types), including the `schema` entry |
| `pnpm build:watch` | Rebuild on change |
| `pnpm typecheck` | `tsc --noEmit` |

## Related packages

- `@apiora/lint-storage` — content-addressed snapshot and bundle bytes
- `@apiora/oas-diagnostics` — diagnostic type stored on a published job
- `@apiora/contracts` — HTTP shapes for the studio lint API
