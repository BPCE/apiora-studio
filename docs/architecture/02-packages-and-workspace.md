# Packages and pnpm workspace

## pnpm workspace

`pnpm-workspace.yaml` includes:

```yaml
packages:
  - 'packages/*'
  - 'apps/*'
```

Every folder with a `package.json` under those globs is part of the workspace.

## Product versions and lockstep releases

All workspace applications and internal packages, including the root manifest, use the product version in `version.txt`. Lockstep keeps source manifests, locally built packages and release inventories aligned while Apiora is delivered as one product. It does not publish private packages or give them independent release cycles.

Release Please remains the only release orchestrator:

- `version.txt` is the product version reference. `.release-please-manifest.json` records the same root version for Release Please.
- `release-please-config.json` keeps one root `simple` release and a single list of `extra-files` entries, each using `type: json`, an explicit workspace `package.json` path and `jsonpath: $.version`. The `simple` strategy updates `version.txt` and `CHANGELOG.md`; the manifest workflow updates its root version in the same Release PR.
- The action is pinned to `release-please-action` v5.0.0, whose [locked engine is Release Please 17.6.0](https://github.com/googleapis/release-please-action/blob/45996ed1f6d02564a971a2fa1b5860e934307cf7/package-lock.json). Its [configuration schema supports targeted JSON updates](https://github.com/googleapis/release-please/blob/v17.6.0/schemas/config.json). Do not replace the strategy with `node`: generic JSON updates intentionally leave dependency ranges untouched.
- Review and merge the normal Release PR; do not edit all version fields by hand. Tags and draft releases are created only by the existing release step. The existing quality/security gates then control image publication and release finalization. Immutable version/SHA tags and moving image aliases retain their existing behavior. PR images use temporary build tags/PR labels, not a released SemVer.
- The frontend generator still reads `version.txt` into its ignored `public/version.json`; the backend still reads `APP_VERSION` or `version.txt`. Package fields do not replace these runtime sources. Deployments should set any `APP_VERSION` override consistently with their image/release. HTTP API, OpenAPI document, ruleset and lint-engine versions are separate concerns.

### Consistency checks and new packages

Run `pnpm check:versions` and `pnpm test:versions` from the root. The checker uses pnpm's own workspace discovery, including custom globs and exclusions, and always includes the root manifest. No application dependency or extra package-discovery list is needed. It checks every version against `version.txt`, checks the Release Please root manifest and verifies exact coverage of `extra-files`. Missing versions, stale versions, missing/duplicate updaters, unknown targets, non-targeted updates and incompatible root release overrides fail with file-specific errors. Stable SemVer matches the existing release workflow's supported format.

The reusable quality workflow runs these checks regardless of Turborepo's affected-project filtering, so changing only the versioning configuration cannot skip them. The Release workflow also checks the generated PR head through a read-only job without installing application dependencies. This avoids relying on automatic PR CI execution: [GitHub-token-created PR workflows can require approval](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow). The dedicated result appears on the Release workflow run; it does not replace PR branch protection or approval of the remaining PR CI checks.

For a new workspace package:

1. Follow the existing app/library conventions and set its `version` to the current `version.txt` value; retain its intended private/distribution settings.
2. Add exactly one targeted JSON entry to the root `extra-files` array. Use the actual path discovered by pnpm, not a glob or a second maintained list.
3. Keep internal dependencies and peers on `workspace:*` while they participate in lockstep. Run both version checks and the relevant package build/tests. Update the lockfile only when dependency declarations actually require it.

To diagnose a failure, compare the named manifest and configured updater with `version.txt`. A diagnostic shows the expected version and the observed value (or `<missing>`). In a Release PR, all product versions should move together; repair missing updater coverage rather than changing the product version to silence CI. To inspect without pnpm's dependency preflight after a manual metadata edit, run `node scripts/check-versions.mjs`; it still invokes pnpm for workspace discovery. A normal release needs no manual synchronization step.

### Future transition to independent npm versioning

No package is excluded today. Do not silently drop an `extra-files` entry: CI will reject the omission. When an independent release is actually needed:

1. Remove that package's root lockstep updater and configure its exact package directory as a separate Release Please component, with its own strategy (normally `node`), component-qualified tag, manifest entry and package-local changelog. Leave the root product strategy and `version.txt` reference intact.
2. Adapt the checker in the same PR to derive the independently managed scope from those Release Please component paths, verify their own manifest versions and require all remaining workspace packages in lockstep. Keep workspace discovery with pnpm; do not introduce a parallel exclusion list. The current checker deliberately rejects additional components until that policy exists.
3. Adapt action-output selection, PR checks and release routing before enabling the component. Current image/SBOM jobs consume root product outputs; an independent npm release must not accidentally trigger a product image release. Keep its Semantic Versioning and changelog scoped to its public API and conventional commits.
4. Review the package's public API, exports/types/ESM/CJS, license files and build contents. Inspect a local `pnpm pack` artifact for resolved workspace dependency/peer ranges and ensure every runtime dependency is publicly available, bundled appropriately or published in the required order. Update consumers and lockfile intentionally. Review provenance, credentials and registry permissions separately.
5. Only then change publication settings and add an explicit npm publication workflow after review. Nothing in the current change alters `private`, names or distribution methods, or publishes a package.

## Internal dependencies

Use the `workspace:` protocol in `package.json`:

```json
{
  "dependencies": {
    "@apiora/contracts": "workspace:*",
    "@apiora/design-tokens": "workspace:*",
    "@apiora/angular-ui": "workspace:*"
  }
}
```

`@apiora/contracts` holds the shared Zod API schemas consumed by both the backend and the frontend. See [@apiora/contracts](https://github.com/BPCE/apiora-studio/blob/main/packages/contracts/README.md) and the [shared contracts guide](../guides/04-shared-contracts.md).

OpenAPI **check** and **lint** live in dedicated packages reusable by the backend, frontend, and a future VS Code extension. See [Openapi Tooling Packages](./10-openapi-tooling-packages.md).

After `pnpm install`, pnpm symlinks:

```text
apps/frontend/node_modules/@apiora/angular-ui
  → ../../../packages/angular-ui
```

No npm publish is required for local development.

## Adding a dependency to an app

From the monorepo root:

```bash
pnpm add @apiora/angular-ui --filter @apiora/frontend --workspace
```

Or edit `apps/frontend/package.json` manually and run `pnpm install`.

## Running commands in one package

```bash
pnpm --filter @apiora/angular-ui build
pnpm --filter @apiora/frontend start
pnpm -r run build
```

Root `package.json` scripts are shortcuts:

| Script | Action |
|--------|--------|
| `pnpm build` | Build all workspace packages |
| `pnpm build:ui` | Build UI kit |
| `pnpm test:ui` | UI unit tests |
| `pnpm dev` | Full stack + package watches |
| `pnpm dev:back` | Nest watch |
| `pnpm dev:front` | Build packages, then Angular serve |
| `pnpm storybook` | Storybook dev |

## Angular + pnpm hoisting

`pnpm-workspace.yaml` at the monorepo root hoists Angular packages so the app and `angular-ui` share one `@angular/core` tree:

```yaml
publicHoistPattern:
  - '*@angular*'
  - 'rxjs'
  - 'tslib'
```

Workspace packages are **injected** (`injectWorkspacePackages: true`) so Docker can use the standard `pnpm deploy` path for the backend image (no `--legacy`).

If you see "multiple instances of Angular" errors, avoid `npm link`; use `workspace:*` only.

## Building `@apiora/angular-ui`

Local frontend and Storybook compile UI from **source** via TypeScript paths (no `dist` rebuild required for day-to-day app work).

```bash
pnpm build:ui
pnpm build:ui:watch
```

`dist/` is still required for Docker / published consumers of the package.
## Global styles in apps

Load the full design contract via the package export (fonts + tokens + components):

```json
"styles": ["node_modules/@apiora/design-tokens/index.css"]
```

`index.css` imports `fonts.css`, `tokens.css`, and **`components.css`**.

## Creating a new package

Use `@apiora/contracts` as the reference for shared libraries consumed by backend and frontend (Zod schemas + inferred types). For OpenAPI/studio helpers, follow [Openapi Tooling Packages](./10-openapi-tooling-packages.md).

```bash
mkdir -p packages/my-package/src
pnpm --filter @apiora/my-package build
```

Add `workspace:*` in consuming apps, then `pnpm install`.

## Lockfile

Commit `pnpm-lock.yaml` at the monorepo root for reproducible CI and contributor installs.

## CI example

```yaml
- run: npm install -g pnpm@11
- run: pnpm install --frozen-lockfile
- run: pnpm build:ui && pnpm test:ui && pnpm build:back && pnpm test:back
```
