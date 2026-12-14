# Frontend setup

The Angular app already lives in `apps/frontend`. Install from the root **[README](https://github.com/BPCE/apiora-studio/blob/main/README.md)**. This page is only how to **recreate** the app from scratch.

See [Frontend Application](../architecture/09-frontend-application.md) for conventions.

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
