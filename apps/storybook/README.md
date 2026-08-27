# @apiora/storybook

Interactive catalog for **@apiora/angular-ui** and **@apiora/design-tokens**.

## Requirements

- Node 24+
- pnpm 11

## Dev

From monorepo root:

```bash
pnpm storybook
```

Opens [http://localhost:6006](http://localhost:6006).

The catalog compiles components from `packages/angular-ui/src` (no need to rebuild `dist` for local Storybook dev).

## Static build

```bash
pnpm build:storybook
```

Output: `apps/storybook/dist` (deploy to GitHub Pages, Netlify, etc.).

## Theme toolbar

Use **Theme** (light / dark) in the Storybook toolbar. It toggles `.dark` and `data-theme` on `<html>`.

## Add a story

Create `src/stories/<name>.stories.ts` and import from `@apiora/angular-ui`.
