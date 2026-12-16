# Contributing

Thanks for contributing to **Apiora Studio**.

Install: root **[README](./README.md)**. Daily commands: [guides/02-development.md](./docs/guides/02-development.md).

## Branch and commits

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md).
Security reports: [SECURITY.md](./SECURITY.md).

Prefer focused conventional commits:

- `feat(ui): add workspace tab variant`
- `feat(frontend): workspace list page`
- `chore: update pnpm lockfile`
- `docs: clarify file storage paths`
- `ci(release): correct image publication conditions`

Use `ci:`, `chore:`, `docs:` or `test:` for changes limited to CI, build tooling,
maintenance, documentation or tests that do not change application behavior.
Reserve `feat:` and `fix:` for application features and fixes. Release Please uses
the commit **type**, so `fix(ci):` and `feat(ci):` still trigger version bumps.

Apply the same convention to PR titles and the final merge or squash message.
Check the message shown by GitHub before merging; a CI-only correction should
not create an application version bump.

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
pnpm check:versions
pnpm test:versions
pnpm build
pnpm test:ui
pnpm test:back
pnpm lint:back
pnpm lint:front
pnpm build:front
pnpm build:back
```

## Documentation

- How-to → `docs/guides/`
- Technical design → `docs/architecture/`
- Product → `docs/product/`

## Product versioning

All workspace manifests follow `version.txt`. Release Please updates their `$.version` fields in the same root Release PR; do not bump package versions separately. For new package coverage, troubleshooting and the future independent-release procedure, see [Product versions and lockstep releases](./docs/architecture/02-packages-and-workspace.md#product-versions-and-lockstep-releases).

## Recovering a failed release

The `CI` workflow checks pull requests. The `Release` workflow checks every push to `main`, with full quality checks and application inventories even when no version is due. It publishes images only when Release Please creates a draft for the same commit and all required checks pass. This avoids running the same application scans in two workflows after a release PR is merged.

Inspect the failed job before retrying. For a transient registry or GitHub API failure, use **Re-run failed jobs** in Actions, or:

```bash
gh run rerun RUN_ID --failed --repo BPCE/apiora-studio
```

This keeps the successful jobs and their outputs, including the release commit, image digests and immutable artifact IDs. If only SBOM generation or finalization failed, those jobs resume without rebuilding the images. If the image job failed before completing, it rebuilds and rescans both images before publication; no stable image tags have been assigned at that point.

Do not use **Re-run all jobs** for an unfinished release. Release Please has already created its draft and marked the release PR as tagged; running it again does not recreate the delivery outputs. The workflow rejects this case explicitly. After an accidental full rerun, inspect the original attempt and rerun its failed publication job with `gh run rerun --job JOB_ID --repo BPCE/apiora-studio`. Do not delete the draft, move a version tag, or rebuild an already tagged image to work around a failed finalization.

Release artifacts are retained for 30 days, matching GitHub's rerun window. Expired artifacts, inconsistent tags or a failed security scan require investigation; retrying is not an exception to the security policy. A workflow result alone does not establish that a release is available: verify that its draft flag is cleared, that all expected assets are attached, and that both GHCR digests are present in its notes.

## Questions

Open an issue in the repository or discuss with maintainers before large structural changes (for example splitting packages or changing auth models).
