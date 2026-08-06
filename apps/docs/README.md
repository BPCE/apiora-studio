# @apiora/docs

Docusaurus site for the monorepo markdown under [`../../docs`](../../docs).

## Commands

From the repository root:

```bash
pnpm docs:dev
pnpm docs:build
pnpm docs:serve
```

From this folder:

```bash
pnpm start    # http://localhost:3001
pnpm build
pnpm serve
```

## Content source

The site reads **`docs/`** directly (`docusaurus.config.ts` → `path: '../../docs'`). Edit markdown there; no duplicate copy in `apps/docs/`.

## Landing link

`@apiora/frontend` exposes `environment.docsUrl` (default dev: `http://localhost:3001`). Update `environment.prod.ts` when the public docs URL is known.
