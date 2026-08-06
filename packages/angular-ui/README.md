# @apiora/angular-ui

Angular 21 standalone component library for Apiora.

## Peer dependencies

- `@apiora/design-tokens` (CSS variables + component classes)
- `@angular/forms` (form controls)

## Global styles (mandatory)

The kit matches the static HTML template only when the app loads **tokens and component CSS**:

```json
"styles": ["node_modules/@apiora/design-tokens/index.css"]
```

| File (via `index.css`) | Role |
|------------------------|------|
| `fonts.css` | Display font |
| `tokens.css` | `--apiora-*` variables (light / dark) |
| `components.css` | `.apiora-btn`, `.apiora-input`, tabs, nav, segments, … |

Equivalent explicit imports:

```json
"styles": [
  "node_modules/@apiora/design-tokens/fonts.css",
  "node_modules/@apiora/design-tokens/tokens.css",
  "node_modules/@apiora/design-tokens/components.css"
]
```

Angular components set the **same CSS classes** as the template (`apiora-btn-primary`, `apiora-workspace-tab--active`, …). Many use `ViewEncapsulation.None` so those global rules apply to the host. Modal, toast, and similar kit-only pieces keep encapsulated SCSS on tokens.

If `components.css` is missing, Storybook and the app will look unstyled even when components render correctly.

## Conventions

Every component: `.ts` + `.html` + `.scss` (see [CONVENTIONS.md](./CONVENTIONS.md)).

## Build and test

From monorepo root:

```bash
pnpm build:ui
pnpm test:ui
pnpm build:ui:watch   # used by pnpm dev
```

## Setup

```bash
pnpm add @apiora/angular-ui @apiora/design-tokens @angular/forms
```

```ts
import { ButtonComponent, InputComponent, ThemeService, ToastHostComponent } from '@apiora/angular-ui';
```

Add `<apiora-toast-host />` once in the app root for `ToastService`.

Use `provideZonelessChangeDetection()` in the app bootstrap when running zoneless.

## Component index

| Area | Selectors |
|------|-----------|
| Actions | `apiora-button` |
| Forms | `apiora-label`, `apiora-input`, `apiora-textarea`, `apiora-select`, `apiora-checkbox`, `apiora-field`, `apiora-dropzone`, `apiora-radio-group`, `apiora-radio`, `apiora-switch` |
| Feedback | `apiora-badge`, `apiora-spinner`, `apiora-empty-state`, `apiora-loading-overlay`, `apiora-toast`, `apiora-toast-host` |
| Surfaces | `apiora-panel`, `apiora-card` |
| Layout | `apiora-sticky-chrome`, `apiora-app-header`, `apiora-split-panel`, `apiora-divider` |
| Navigation | `apiora-top-nav-link`, `apiora-step-nav-link`, `apiora-segment`, `apiora-segment-group` |
| Tabs | `apiora-tab-list` (`variant`: `workspace` \| `underline` \| `panel`), `apiora-tab`, `apiora-tab-panel` |
| Modal | `apiora-modal`, `apiora-modal-header`, `apiora-modal-body`, `apiora-modal-footer` |
| Overlay | `apiora-dropdown-panel` |
| Brand | `apiora-logo-wordmark`, `apiora-logo-tagline` |
| Editor | `apiora-problem-list`, `apiora-problem-item` |
| Theme | `ThemeService`, `ToastService` |

## Examples

```html
<apiora-button variant="secondary" size="xs" [compact]="true">Export</apiora-button>

<apiora-field label="Email" controlId="email" [required]="true">
  <apiora-input id="email" formControlName="email" type="email" />
</apiora-field>

<apiora-tab-list variant="workspace" [(selected)]="tab">
  <apiora-tab value="form">API Info</apiora-tab>
  <apiora-tab value="code">Code Editor</apiora-tab>
</apiora-tab-list>

<apiora-modal [open]="showModal" (closed)="showModal = false">
  <apiora-modal-header titleId="import-title" (close)="showModal = false">Import</apiora-modal-header>
  <apiora-modal-body>...</apiora-modal-body>
  <apiora-modal-footer>...</apiora-modal-footer>
</apiora-modal>
```
