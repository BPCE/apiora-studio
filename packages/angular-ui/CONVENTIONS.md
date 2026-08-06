# @apiora/angular-ui conventions

## File structure (required)

Each component lives in its own folder with **separate files**:

```text
lib/button/
  button.component.ts      # class, inputs, outputs, host bindings
  button.component.html    # template only
  button.component.scss    # component-specific styles (if any)
  button.component.spec.ts # unit tests (smoke / behavior)
```

**Do not** put `template:` or `styles:` inline in the `@Component` decorator.

```ts
@Component({
  templateUrl: './button.component.html',
  styleUrl: './button.component.scss',
})
```

## Global styles (required in consuming apps)

Template parity relies on **two layers**:

1. **`@apiora/design-tokens`** in `angular.json` / `styles`:

   ```json
   "styles": ["node_modules/@apiora/design-tokens/index.css"]
   ```

   `index.css` loads `fonts.css`, `tokens.css`, and **`components.css`** (classes `apiora-btn`, `apiora-input`, `apiora-segment`, tabs, nav, etc.).

2. **Angular components** apply the **same class names** on the host or native control (`apiora-btn-primary`, `apiora-workspace-tab--active`, …).

Without `components.css`, hosts get the right classes but **no visual styles**.

## Styling strategy

| Kind | Where styles live | Encapsulation |
|------|-------------------|---------------|
| Template parity (button, input, segment, tabs, nav, panel, …) | `design-tokens/components.css` | `ViewEncapsulation.None` on host; template class names from static HTML |
| Kit-only (modal, toast, card, badge, switch, …) | Component `.scss` with `var(--apiora-*)` | Default encapsulation |

Rules:

- Do not import `@apiora/design-tokens` from component `.ts` files.
- Prefer `var(--apiora-*)` in component SCSS; avoid hardcoded hex unless matching legacy template rules in `components.css`.
- Use **template class names** on hosts (`apiora-btn`, not `apiora-button--primary`).
- Modifier classes follow the static template: `apiora-btn-primary`, `apiora-segment-active`, `apiora-top-nav-link-active`, `apiora-label-row`.
- `lib/styles/_control.scss` is optional for encapsulated controls; template-parity inputs use `components.css` on the native `<input>`.

## Angular

- Standalone components
- `ChangeDetectionStrategy.OnPush`
- Signal APIs: `input()`, `output()`, `model()` for two-way binding
- Form controls: `ControlValueAccessor` in `.ts`, separate `.html` / `.scss`
- Zoneless-friendly: use `provideZonelessChangeDetection()` in apps and tests

## Public API

Export from `src/public-api.ts` only. No deep imports into `lib/`.

## Tests

- Jest + `jest-preset-angular` (zoneless setup)
- Run: `pnpm test:ui` from monorepo root
- Prefer smoke tests: host classes, CVA wiring, tab selection, disabled / aria behavior
- Spec files live next to the component; excluded from the library build via `tsconfig.json` `exclude`
