# @apiora/design-tokens

Design tokens for the Apiora API platform. CSS custom properties, plus JSON and TypeScript for non-CSS stacks.

**This package is tokens only.** UI components (buttons, inputs, navigation, etc.) live in `@apiora/angular-ui` or your own framework kit built on these variables.

## Features

- Light and dark themes via CSS variables
- Semantic naming (`color-text-primary`, `color-btn-primary-bg`, …)
- JSON and TypeScript mirrors
- Optional display font (`fonts.css`)
- No runtime JavaScript required

## Installation

### npm

```bash
npm install @apiora/design-tokens
# or
pnpm add @apiora/design-tokens
```

### Apiora Studio

```json
{
  "dependencies": {
    "@apiora/design-tokens": "workspace:*"
  }
}
```

## Quick start

**Tokens only** (recommended for component libraries):

```css
@import '@apiora/design-tokens/tokens.css';
```

**Tokens + display font**:

```css
@import '@apiora/design-tokens';
```

### Angular (`@apiora/angular-ui`)

In `angular.json` (fonts + tokens + component classes):

```json
"styles": [
  "node_modules/@apiora/design-tokens/index.css",
  "src/styles.scss"
]
```

Import components from `@apiora/angular-ui`; they consume `--apiora-*` variables and shared `apiora-*` classes from `components.css`.

### React / Vite

```ts
import '@apiora/design-tokens/tokens.css';
```

Use `tokens.json` to feed your theme (MUI, Tailwind `@theme`, styled-components, etc.).

## Package exports

| Subpath | Description |
|---------|-------------|
| `@apiora/design-tokens` | `index.css`: fonts + tokens + components |
| `@apiora/design-tokens/index.css` | Same as `.` (filesystem path for Angular `styles`) |
| `@apiora/design-tokens/tokens.css` | CSS custom properties only |
| `@apiora/design-tokens/fonts.css` | Plus Jakarta Sans (Google Fonts CDN) |
| `@apiora/design-tokens/components.css` | Shared `apiora-*` component classes |
| `@apiora/design-tokens/tokens.json` | Static token map |
| `@apiora/design-tokens/ts` | `APIORA_TOKENS`, `cssVar()`, types |

## Theming

Default theme is **light** on `:root`.

**Dark mode**:

```html
<html class="dark">
```

```html
<html data-theme="dark">
```

```ts
document.documentElement.classList.toggle('dark', isDark);
```

With `@apiora/angular-ui`, use `ThemeService` for class toggling, persistence, and system preference.

## Token categories

| Category | Examples |
|----------|----------|
| Brand | `--apiora-gradient-brand-wordmark`, `--apiora-color-brand-violet` |
| Primary | `--apiora-color-primary-500` |
| Neutral | `--apiora-color-neutral-700` |
| Text | `--apiora-color-text-primary`, `--apiora-color-text-muted` |
| Surfaces | `--apiora-color-surface-raised`, `--apiora-color-page-bg` |
| Buttons | `--apiora-color-btn-primary-bg`, `--apiora-color-btn-secondary-fg` |
| Forms | `--apiora-color-input-border`, `--apiora-color-focus-ring` |
| Navigation | `--apiora-color-nav-active-bg` |
| Status | `--apiora-color-success-500`, `--apiora-color-danger-500` |
| Layout | `--apiora-space-4`, `--apiora-radius-md`, `--apiora-z-sticky` |
| Motion | `--apiora-duration-fast`, `--apiora-easing-standard` |

Dark overrides are defined in `tokens.css` under `.dark` and `[data-theme='dark']`.

## TypeScript

```ts
import { APIORA_TOKENS, cssVar, type ApioraTokens } from '@apiora/design-tokens/ts';

const primary = APIORA_TOKENS.color.primary['500'];
const style = { color: cssVar('color-text-primary') };
```

## Fonts

`fonts.css` loads **Plus Jakarta Sans** (weights 400 to 800, matching the static HTML template). `--apiora-font-sans` and `--apiora-font-display` both resolve to that stack; `components.css` applies it on `html` and `body`.

For strict CSP or offline deployments:

1. Self-host the font files.
2. Skip `fonts.css` and override `--apiora-font-display` / `--apiora-font-sans` in your global styles.

## Architecture

```text
@apiora/design-tokens     CSS variables (this package)
        |
        v
@apiora/angular-ui        Standalone Angular components
        |
        v
@apiora/frontend          Application (routes, features, API)
```

Do not add component CSS to this package. Extend the UI kit instead.

## Versioning

[Semantic Versioning](https://semver.org/):

- **Major:** removed or renamed CSS variables
- **Minor:** new tokens, backward compatible
- **Patch:** value adjustments, same names

## License

Apache License 2.0 — see the root [LICENSE](../../LICENSE). Set `"private": false` in `package.json` when publishing to npm.

## Related packages

- `@apiora/angular-ui` - Angular 21 component library
- `@apiora/frontend` - Apiora web application
