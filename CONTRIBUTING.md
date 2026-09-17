# Contributing

Thanks for contributing to **Apiora Studio**.

## Scope of this repository

- Design tokens and Angular UI kit (`packages/`)
- Angular platform app (`apps/frontend`)
- Nest API (`apps/backend`)
- Storybook UI catalog (`apps/storybook`)
- Docusaurus docs site (`apps/docs`)
- Product and architecture documentation (`docs/`)

## Branch and commits

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md).
Security reports: [SECURITY.md](./SECURITY.md).

Prefer focused conventional commits:

- `feat(ui): add workspace tab variant`
- `feat(frontend): workspace list page`
- `chore: update pnpm lockfile`
- `docs: clarify file storage paths`

## Code style

### `@apiora/angular-ui`

- Standalone components only
- `ChangeDetectionStrategy.OnPush`
- Signal inputs/outputs
- Separate `.ts`, `.html`, `.scss` per component
- No business logic or HTTP in the UI package
- Load `@apiora/design-tokens/index.css` in consuming apps

### `@apiora/frontend`

- Feature folders with lazy routes
- Signal stores per feature
- Presentational components: inputs/outputs only
- Reusable UI without business logic: `@apiora/angular-ui`

### File size

Keep TypeScript files under **800 lines**. Extract helpers, parsers, or controllers next to the feature instead of growing a page or codec. Prefer smaller modules (about 400–600 lines) when a split is obvious.

### Tokens

- Add semantic tokens, not one-off page colors
- Update both `:root` and `.dark` in `tokens.css`
- Put shared component classes in `components.css` when they match the design contract

## Before opening a PR

```bash
pnpm install
pnpm build
pnpm test:ui
pnpm test:back
pnpm lint:back
pnpm lint:front
pnpm build:front
pnpm build:back
```

## Documentation

- Product changes → `docs/product/`
- Technical design → `docs/architecture/`
- How-to → `docs/guides/`
- Install / quick start → `INSTALL.md` and root `README.md`

## Questions

Open an issue in the repository or discuss with maintainers before large structural changes (for example splitting packages or changing auth models).
