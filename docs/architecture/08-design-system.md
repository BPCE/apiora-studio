# Design system

## Packages

| Package | Role |
|---------|------|
| `@apiora/design-tokens` | CSS variables, component classes, JSON, TypeScript |
| `@apiora/angular-ui` | Angular 21 standalone components |
| `@apiora/frontend` | Product application |
| `@apiora/storybook` | Public UI catalog |

Community React (or other) kits should depend on `@apiora/design-tokens` only and ship their own components.

## @apiora/design-tokens

Single responsibility: **visual contract**.

| File | Purpose |
|------|---------|
| `tokens.css` | All `--apiora-*` variables (light + dark) |
| `fonts.css` | Plus Jakarta Sans |
| `components.css` | Shared classes: `apiora-btn`, `apiora-input`, tabs, nav, segments, … |
| `index.css` | `fonts.css` + `tokens.css` + `components.css` |
| `tokens.json` | Tooling / React themes |
| `ts/` | `APIORA_TOKENS`, `cssVar()` |

### Mandatory in consuming apps

```json
"styles": ["node_modules/@apiora/design-tokens/index.css"]
```

Without `components.css`, Angular hosts get correct class names but **no visual styles**.

### Theming

```html
<html class="dark">
```

Use `ThemeService` from `@apiora/angular-ui` in Angular apps.

## @apiora/angular-ui

Presentational components only. Each component uses separate `.ts`, `.html`, and `.scss` files.

Template-parity components use **`ViewEncapsulation.None`** and the same CSS classes as `components.css` (`apiora-btn-primary`, `apiora-workspace-tab--active`, …).

### Forms

`Label`, `Input`, `Textarea`, `Select`, `Checkbox`, `Field`, `Dropzone`, `RadioGroup`, `Radio`, `Switch`

### Actions and feedback

`Button`, `Badge`, `Spinner`, `EmptyState`, `LoadingOverlay`, `Toast`, `ToastHost`, `ToastService`

### Layout and surfaces

`Panel`, `Card`, `StickyChrome`, `AppHeader`, `SplitPanel`, `Divider`

### Navigation and tabs

`TopNavLink`, `StepNavLink`, `Segment`, `SegmentGroup`, `TabList` (`variant`: `workspace` | `underline` | `panel`), `Tab`, `TabPanel`

### Overlays

`Modal`, `ModalHeader`, `ModalBody`, `ModalFooter`, `DropdownPanel`

### Brand and editor

`LogoWordmark`, `LogoTagline`, `ProblemList`, `ProblemItem`, `ThemeService`

Conventions: `OnPush`, signal `input()` / `output()` / `model()`, `ControlValueAccessor` on form controls. See [angular-ui conventions](https://github.com/BPCE/apiora-studio/blob/main/packages/angular-ui/CONVENTIONS.md).

## @apiora/storybook

Interactive catalog (Storybook 10 + Angular 21 builder).

```bash
pnpm storybook          # http://localhost:6006
pnpm build:storybook    # static site in apps/storybook/dist
```

- Stories: `apps/storybook/src/stories/`
- Theme toolbar: light / dark (`.dark` + `data-theme` on `<html>`)
- Compiles UI from `packages/angular-ui/src` via TypeScript paths (no `dist` rebuild for catalog dev)

Deploy `apps/storybook/dist` to GitHub Pages or Netlify for public OSS documentation.

## @apiora/frontend

- Lazy routes per domain
- Signal stores per feature
- Imports UI from `@apiora/angular-ui`, never duplicated markup
- **Shipped today:** landing, admin, workspace hub, project list, full API journey (Info → Endpoints), YAML code tab, Swagger preview, Spectral linter panel with field navigation
- **Saves via:** live session document, then `PUT /projects/:id/spec` (600 ms debounce); **target:** Yjs + WebSocket (no explicit Save). See [Studio spec session](./11-studio-spec-session.md).
- **Planned modules:** workspace OAS tools, rules catalogue, shared assets library, assistant tab content

## React or other frameworks

1. `pnpm add @apiora/design-tokens`
2. Import `index.css` or map `tokens.json`
3. Build components in a separate package (e.g. `@apiora/react-ui`)

## Publishing

`@apiora/design-tokens` and `@apiora/angular-ui` can be published independently from the monorepo.
