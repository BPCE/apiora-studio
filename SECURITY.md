# Security Policy

## Reporting a vulnerability

Do **not** open a public GitHub issue for security vulnerabilities.

Report them privately through **GitHub Security Advisories**:
[Report a vulnerability](https://github.com/BPCE/apiora-studio/security/advisories/new).

Please include a description of the issue, steps to reproduce, affected versions, and any proof-of-concept you can share privately.

We will acknowledge reports as soon as we can and keep you informed of the status.

## Supported versions

Security fixes are applied on the latest released version of Apiora Studio (`main` and the current GitHub release). Older tags are not patched separately.

## CI inventories and release checks

Every pull request builds and scans the backend, frontend and linter images with Grype. HIGH and CRITICAL vulnerabilities block the checks, including findings without a fix. Findings covered by the [temporary image exceptions](.github/grype-image-exceptions.yml) are excluded from the image gates and retained in the JSON reports. The container workflow checks the UTC expiry date when it selects the policy for the image scans. Scanner errors also fail the job. On every push to `main`, the Release workflow runs the full quality checks and dependency inventory once for that exact commit. If Release Please creates a draft, publication requires those checks and all three image scans to pass. The workflow publishes the locally scanned images without rebuilding them. It publishes the GitHub release after verifying its assets and image tags.

Syft generates the application and tooling SPDX 2.3 inventories below for every pull request and release. A release also includes inventories of the published container images:

| Inventory                                     | Scope                                                                                                             |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `apiora-studio-backend-production.spdx.json`  | Backend production dependencies, including transitive and workspace packages, isolated with `pnpm deploy --prod`  |
| `apiora-studio-frontend-production.spdx.json` | Frontend production dependencies before bundling, including transitive and workspace packages                     |
| `apiora-studio-linter-production.spdx.json`   | Linter worker production dependencies, including transitive and workspace packages                                |
| `apiora-studio-tooling.spdx.json`             | Installed `devDependencies` of the workspace and their transitive dependencies, from a fresh `pnpm install --dev` |
| `apiora-studio-backend-VERSION.spdx.json`     | Published backend image, scanned by immutable digest, including OS and runtime components                         |
| `apiora-studio-frontend-VERSION.spdx.json`    | Published frontend image, scanned by immutable digest, including Nginx and OS components                          |
| `apiora-studio-linter-VERSION.spdx.json`      | Published linter image, scanned by immutable digest, including OS and runtime components                          |

Application and tooling inventories record the Git commit as their source version. They describe installed dependency packages, not the exact subset of JavaScript retained by the bundler. Production and tooling can share a transitive package. The tooling inventory covers packages declared as development dependencies; it does not represent every binary on the CI runner or the production dependencies of separately delivered documentation/Storybook applications.

The application catalog uses installed package manifests rather than the full monorepo lockfile, so production inventories do not absorb unrelated development dependencies. Syft's native missing-version filter excludes incomplete nested manifests such as RxJS subpath declarations; their enclosing versioned package remains inventoried. License metadata comes from local packages, with remote enrichment disabled. Missing license information remains visible as `NOASSERTION`.

The pnpm patch for `khroma@2.1.0` adds the missing `license: MIT` package metadata, matching the MIT license file distributed in that exact upstream package. This lets Trivy read the declared SPDX license without ignoring missing-license findings. It changes no executable code and can be removed when an upstream release includes the metadata.

Grype scans all three production application SBOMs with the same HIGH/CRITICAL threshold as the images. This also covers frontend dependencies whose npm metadata is no longer present in the final Nginx image. The JSON vulnerability reports are retained alongside the SBOMs.

Trivy reads these application SBOMs to produce license reports. Production checks permit the explicit permissive license list in [`.github/license-policy.yaml`](./.github/license-policy.yaml), plus OFL-1.1 for bundled fonts as described below. Other restrictive licenses and unknown or missing licenses block publication. SPDX license expressions are evaluated by Trivy; an expression containing an unknown license requires review. A permissive license missing from the list must be reviewed and added explicitly. Tooling license findings are reported without blocking, while failures to generate its inventory or report still fail CI. This license policy applies to application packages; image SBOMs retain the separate OS/runtime license inventory.

The bundled Plus Jakarta Sans font is accepted under [OFL-1.1](https://openfontlicense.org/open-font-license-official-text/). The font retains its license and copyright notices; this does not change the application's Apache-2.0 license. Modified fonts require a separate review of the Reserved Font Name conditions. The policy classifies OFL-1.1 as `notice` for this use; this is not a general approval of copyleft software. Angular's generated `3rdpartylicenses.txt`, including the font notices, is copied into the frontend image and served at `/3rdpartylicenses.txt`.

SBOMs and JSON license reports remain available as workflow artifacts for 30 days, including when the license checks fail. Successful releases attach the application reports, their checksum manifest, and the three image SBOMs. Allowing a license does not discharge attribution, copyright, NOTICE, or other distribution obligations; this check is not a complete legal compliance assessment.

![pr_workflow_diagram](./.github/workflows_diagrams/pr_workflow_diagram.png)

![release_workflow_diagram](./.github/workflows_diagrams/release_workflow_diagram.png)

## Operational notes

### Secrets and workflow checks

TruffleHog scans the commits between the PR base and the tested revision, or between the previous and current commit on `main`. This includes secrets introduced and then removed within that range. All detected findings and scan errors block the quality gate. Verification against credential providers is disabled: suspected credentials are not sent to third-party APIs. GitHub annotations identify the detector and source location without including the credential value; raw secret reports are not uploaded as artifacts.

Findings require individual review, and a real exposed secret must be revoked or rotated before removing it from code.

Actionlint checks workflow syntax, expressions and shell commands. Zizmor blocks findings of MEDIUM or HIGH severity and scanner failures; its checks include online audits for known vulnerable actions. Lower-severity recommendations are reviewed separately. In particular, the newer `$/` self-repository syntax is not yet accepted by actionlint 1.7.12; reusable workflows continue to use the supported same-commit `./.github/workflows/` form. The workflow diagnostic artifacts are retained for 30 days.

### Monitoring published releases

The `Released artifact security` workflow rescans the latest stable release daily and can be dispatched for a specific stable tag. It verifies the downloaded application and image SBOMs against GitHub release asset digests, then scans the application inventories and the exact registry image digests with fresh Grype advisory data. HIGH/CRITICAL findings and scan errors fail the workflow; reports and source references are retained for 30 days. This workflow never rebuilds or republishes images.

Maintainers should enable GitHub Actions failure notifications and review the failing component's report. A new finding is fixed through a normal PR and a new release. Rescanning does not remove previously published images or patch existing deployments.

### Local configuration

- Never commit `.env` or `.env.secrets`. Use the committed `.env.example` / `.env.secrets.example` files as templates.
- Do not ship default admin credentials. Generate `ADMIN_PASSWORD_HASH` locally (`pnpm --filter @apiora/backend admin:hash-password`).
- Product security design (JWT, tenant isolation, storage paths) is documented in [`docs/architecture/07-security-and-deployment.md`](./docs/architecture/07-security-and-deployment.md) and [`apps/backend/docs/06-security-and-operations.md`](./apps/backend/docs/06-security-and-operations.md).

### Local benchmark credentials

The isolated k6 runner generates a fresh PostgreSQL password for every invocation
and passes it to its own Compose project. It does not read development database
credentials. Generated application configuration and container inspections contain
these disposable credentials and must remain private local artifacts.

The unverified Postgres finding in PR #165 refers to the former hardcoded
`benchmark-local-only` password in the runner's `DATABASE_URL`. That value was
synthetic, used only for the newly created local `apiora_k6` database, and was not
a BPCE or production credential. The standalone Compose file retains this explicit
local-only default for manual use; the runner always overrides it.

The workflow scans commit history, so replacing the URL does not remove a finding
from earlier PR commits. Review that finding individually; do not disable the
scanner, add a blanket exclusion, or assume a clean working-tree scan clears the
historical alert. Any history cleanup requires separate maintainer approval.
