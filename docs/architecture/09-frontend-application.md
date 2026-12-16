# Frontend application

The Angular application (`@apiora/frontend`) lives in `apps/frontend/`. This guide documents scaffold and conventions.

## Generate the app

From the repository root:

```bash
cp apps/frontend/package.json /tmp/apiora-frontend.package.json

pnpm dlx @angular/cli@21 new frontend \
  --directory apps/frontend \
  --style css \
  --routing \
  --ssr false \
  --skip-git
```

Restore workspace settings in `apps/frontend/package.json`:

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

Then:

```bash
pnpm install
pnpm build
```

## Global styles in `angular.json`

Load tokens and component CSS via the package export:

```json
"styles": [
  "node_modules/@apiora/design-tokens/index.css",
  "src/styles.css"
]
```

## Bootstrap theme

In `app.component.ts` (or `app.config.ts` with an `APP_INITIALIZER`):

```ts
import { Component, inject } from '@angular/core';
import { ThemeService } from '@apiora/angular-ui';

@Component({ /* ... */ })
export class AppComponent {
  constructor() {
    inject(ThemeService).init();
  }
}
```

Dark mode toggles the `dark` class on `document.documentElement`, matching token definitions.

## Use UI components

```ts
import { ButtonComponent } from '@apiora/angular-ui';

@Component({
  standalone: true,
  imports: [ButtonComponent],
  template: `
    <apiora-button variant="primary" (clicked)="save()">
      Save
    </apiora-button>
  `,
})
export class ExamplePage {
  save() { /* ... */ }
}
```

Add `<apiora-toast-host />` once at app root when using `ToastService`.

## Dev scripts

Prefer the full stack from the monorepo root:

```bash
pnpm dev
```

Or split terminals (`contracts` / OpenAPI `dist/` must exist; UI kit is compiled from source via paths):

```bash
pnpm build            # once / when non-UI packages change
pnpm build:ui:watch   # optional (Storybook / dist consumers)
pnpm dev:back         # terminal 2
pnpm --filter @apiora/frontend start   # terminal 3
```

Solo frontend shortcut (builds packages, then serves):

```bash
pnpm dev:front
```

## Target folder structure

```text
apps/frontend/src/app/
  core/           config, auth, http, shell
  shared/         app-specific utilities (not in angular-ui)
  features/
    landing/
    workspace/
    projects/
    project-editor/
    oas-tools/
    rules/
    assistant/
```

- **Container** pages: orchestration, stores, API calls
- **Presentation** components: inputs/outputs only
- **Reusable UI** without business logic: `@apiora/angular-ui`

Align feature names with [Scope and Vision](../product/01-scope-and-vision.md).

Live Form / Code / Swagger sync for an open project is documented in [Studio spec session](./11-studio-spec-session.md).

## API base URL (no `/api` path prefix, no dev proxy)

The Nest API is versioned at **`/v1`** (see `API_VERSION_URI_PREFIX` in the backend). Do **not** add a `/api` segment to HTTP paths.

Production puts **api** on the **hostname** (`api.example.com`), not in the path. A path like `/api/v1/...` would duplicate that and must be avoided.

The frontend calls the API with a **full origin** in every environment. No `proxy.conf.json` on `ng serve`: dev and prod both use separate origins (localhost ports locally, `app.` / `api.` subdomains in production), so **CORS on Nest is required anyway** and a dev proxy would only hide that setup.

| Environment | `apiOrigin` (example) | Full URL example |
|-------------|----------------------|------------------|
| Local | `http://localhost:3000` | `http://localhost:3000/v1/projects` |
| Production | `https://api.example.com` | `https://api.example.com/v1/projects` |

`environment.ts`:

```ts
export const environment = {
  production: false,
  apiOrigin: 'http://localhost:3000',
  apiPrefix: '/v1',
};
```

`environment.prod.ts`:

```ts
export const environment = {
  production: true,
  apiOrigin: 'https://api.example.com',
  apiPrefix: '/v1',
};
```

HTTP client: `${environment.apiOrigin}${environment.apiPrefix}/projects`.

Backend must allow the frontend origin in CORS (for example `http://localhost:4200` in dev, `https://app.example.com` in prod). See [Security and Deployment](./07-security-and-deployment.md) and [security and operations](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/docs/06-security-and-operations.md).

## Angular version alignment

The monorepo targets **Angular 21** (standalone, signals, zoneless-friendly). Keep the same major across:

- `apps/frontend`
- `packages/angular-ui`

After a bump:

```bash
pnpm build:ui
pnpm test:ui
pnpm --filter @apiora/frontend build
```
