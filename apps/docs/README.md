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

`@apiora/frontend` loads `/config.json` at runtime. Local `ng serve` falls back to `http://localhost:3001`. Docker sets `DOCS_URL` (default `https://docs.apiora.studio`).
