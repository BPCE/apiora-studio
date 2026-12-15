# Frontend e2e (Playwright)

Contract sync tests for Form ↔ Code Editor ↔ Swagger ↔ session. Product model: [Studio spec session](../../docs/architecture/11-studio-spec-session.md).

## Run

From `apps/frontend`:

```bash
pnpm test:e2e
```

Or from the monorepo root:

```bash
pnpm test:front:e2e
```

Playwright starts `ng serve` on `127.0.0.1:4200` unless a server is already running (`reuseExistingServer`). Skip auto-start with `E2E_SKIP_WEBSERVER=1` when you already have the app up.

## Security persistence

Run `security-requirements.spec.ts` from the repository root with the isolated review environment. It uses a temporary PostgreSQL database, object storage and a real API. Start the local dependencies and build the backend and worker first. Use the directory printed by the start command as `REVIEW_DIR`.

```bash
node scripts/modeling-review-environment.mjs start
REVIEW_DIR='/tmp/apiora-modeling-review-<id>'
APIORA_REVIEW_STATE="$REVIEW_DIR/state.json" pnpm --filter @apiora/frontend exec playwright test security-requirements.spec.ts
node scripts/modeling-review-environment.mjs stop "$REVIEW_DIR"
```

The suite skips when `APIORA_REVIEW_STATE` is unset. Keep the state file private.

## What is mocked

In the other suites, API calls under `/v1/**` are mocked (no backend required). Auth is a fake JWT in `sessionStorage`. Spec YAML is held in memory so PUT updates survive tab navigation within a test.

## Scenarios (`project-sync.spec.ts`)

1. New project tab switch: no Petstore / ghost operations
2. Paste Petstore then rename title: paths stay
3. Clear description: removed from YAML and Swagger
4. Clear Code Editor then visit Needs: stays empty
5. Needs edit: Code Editor has no `x-apiora-*`
6. Export download: no `x-apiora-*`
7. Paste Petstore then reload: GET/PUT mock keeps Petstore (no resurrected empty spec)
8. Invalid Code Editor YAML: Swagger stays on the last valid contract

## Product defaults (servers)

New Info forms seed `DEFAULT_OPENAPI_SERVERS` from `@apiora/studio-spec` (example production + development URLs). They appear in the form when the loaded YAML has no `servers` array; YAML rebuilt from the form includes them. Keep form ↔ export ↔ Swagger aligned when changing those defaults.

## Linter vs Ace Problems

- **Code Editor → Problems**: structural YAML / OpenAPI parse (`checkOpenApiForEditor`). Empty editor shows "No parse issues."
- **Aside → Linter**: server Spectral results after save. Empty result shows "No Spectral issues found."

Counts can differ; they are different engines, not a sync bug.
