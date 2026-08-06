# Frontend setup

`@apiora/frontend` already exists under `apps/frontend/` (landing, admin, workspace, project journey). Use this guide only when **recreating** the app from scratch.

For day-to-day work prefer `pnpm dev` from the repository root. Solo frontend: `pnpm dev:front` (builds workspace packages first, then serves).

See [Frontend Application](../architecture/09-frontend-application.md) for conventions (tokens, API base URL, feature layout).

## Recreate from scratch (reference)

From the repository root:

```bash
pnpm dlx @angular/cli@21 new frontend --directory apps/frontend --style css --routing --ssr false --skip-git
```

Restore `@apiora/frontend` name and `workspace:*` dependencies, then `pnpm install` and `pnpm build`:

```json
{
  "name": "@apiora/frontend",
  "private": true,
  "dependencies": {
    "@apiora/angular-ui": "workspace:*",
    "@apiora/contracts": "workspace:*",
    "@apiora/design-tokens": "workspace:*",
    "@apiora/oas-diagnostics": "workspace:*",
    "@apiora/oas-parser": "workspace:*",
    "@apiora/studio-spec": "workspace:*"
  }
}
```
