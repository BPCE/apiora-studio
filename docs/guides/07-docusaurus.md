# Docusaurus documentation site

Public documentation is built with [Docusaurus](https://docusaurus.io/) from the markdown in `docs/` (no duplicate content).

## Location

```text
apps/docs/     npm package @apiora/docs
```

Content source: `../../docs` (configured in `apps/docs/docusaurus.config.ts`).

## Local development

From the repository root:

```bash
pnpm install
pnpm docs:dev
```

Opens [http://localhost:3001](http://localhost:3001) with hot reload. The product landing links here via `environment.docsUrl` in dev.

| Command | Hot reload | Search |
|---------|------------|--------|
| `pnpm docs:dev` | Yes | No (dev server) |
| `pnpm docs:build` then `pnpm docs:serve` | No | Yes |
| `pnpm docs:preview` | No | Yes (build + serve) |

Local search (`@easyops-cn/docusaurus-search-local`) only loads the index in **production** mode. `docs:dev` runs `docusaurus start` (development): the navbar search bar is visible but shows a warning until you serve a build. After editing markdown, run `pnpm docs:preview` or `pnpm docs:build && pnpm docs:serve` to test search.

Output: `apps/docs/build/`.

## Landing integration

`@apiora/frontend` reads `environment.docsUrl`:

| File | Value |
|------|--------|
| `environment.ts` | `http://localhost:3001` |
| `environment.prod.ts` | `https://docs.apiora.studio` (update when the public URL is known) |

Links appear in the landing header, open-source section, and footer.

## Editing content

Change files under `docs/` only. The Docusaurus app picks them up on restart (dev) or on the next `pnpm docs:build`.

Sidebar structure: `apps/docs/sidebars.ts` (Product, Architecture, Guides, Tracking).

Mermaid diagrams in `docs/**/*.md` render via `@docusaurus/theme-mermaid` (fenced `mermaid` code blocks).

## Search

Full-text search uses `@easyops-cn/docusaurus-search-local` (offline index, no Algolia). The search bar appears in the navbar; shortcut **⌘K** / **Ctrl+K**.

Because docs are served at `routeBasePath: '/'`, the plugin sets `docsRouteBasePath: '/'` in `docusaurus.config.ts`.

**Important:** search works on `pnpm docs:serve` or `pnpm docs:preview`, not on `pnpm docs:dev`. The index is generated at build time into `search-index.json`.

For production-scale search later, consider [Algolia DocSearch](https://docusaurus.io/docs/search#using-algolia-docsearch).

## Markdown links

Docusaurus strips numeric prefixes from URLs (`01-getting-started.md` → `/guides/getting-started`). When linking between pages in `docs/`:

- Use numbered markdown paths for links between pages in `docs/`: `[Roadmap](../product/02-roadmap.md)`, `[Monorepo overview](../architecture/01-monorepo-overview.md)`. Docusaurus resolves them to the same URLs as slug-only links; GitHub markdown preview needs the file name.
- Folder indexes: `[Architecture](../architecture/)`.
- Files outside `docs/` (`apps/`, `packages/`, monorepo `README.md`): use GitHub blob URLs so they work on the static site.

## Deployment (outline)

1. `pnpm docs:build` in CI.
2. Publish `apps/docs/build/` to static hosting (GitHub Pages, Netlify, S3, etc.).
3. Set `environment.prod.ts` `docsUrl` to the public origin.
4. Optional: serve under a subpath by setting Docusaurus `baseUrl` and rebuilding the frontend link.
