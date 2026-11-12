# CI hardening

## Scope and rollout

Changes are prepared and verified locally before publication. A maintainer must approve each push and every repository-setting change. The GitHub App, GHCR validation images, signatures/provenance and application SAST remain deferred.

| Work item | Implementation and validation |
| --- | --- |
| Correct cache inputs | Frontend builds include `version.txt`. Turbo and the Actions cache use the installed Node version. Hash and affected-task regression checks pass locally. |
| Release recovery and duplicate checks | PR checks run in `CI`; main checks run once in `Release`. Full reruns of unfinished releases fail explicitly; failed-job retries retain successful outputs. Artifact retention is 30 days. Hosted retry validation remains required. |
| Repository protections | Default token permissions changed to read after explicit approval and verified through the API. Main protection still requires an eligible repository plan or visibility. |
| Secret scanning | TruffleHog scans PR/push commit ranges without credential-provider verification. Initial history findings were reviewed locally; a synthetic transient secret verifies detection and redacted diagnostics. |
| Workflow validation | Actionlint and zizmor run in the required security check. Syntax errors, command injection and scan failures must block. External actions and scanner images are pinned. |
| Dependency updates | Planned for the following Renovate branch; no updater configuration or bot is included in this lot. |
| Application SAST | Deferred by maintainer decision after local evaluation; parser limitations must be resolved before integrating a strict required check. See details below. |
| Released-artifact monitoring | Planned for the following monitoring branch; not included in this lot. |
| Signatures and provenance | Deferred by maintainer decision. Revisit keyless Cosign signing for exact image digests, disclosure of repository/workflow identity in the public transparency log, provenance, and verification by consumers together. No signing workflow or signing key is configured. |

The published `v0.27.0` release and successful CI/Release runs on 2026-11-12 establish the nominal delivery path before these local changes. It does not establish that new workflows, retry behavior or schedules work on GitHub; those checks follow approved publication of the branches. Deferred items are not configured.

## Repository settings

The Actions token default was changed from `write` to `read` on 2026-10-16 after explicit maintainer approval, using [workflow-permissions.json](../../../.github/repository-settings/workflow-permissions.json). API readback confirmed the value. Jobs that need write access already declare it explicitly.

Readback on 2026-11-12 still reports `read` and `can_approve_pull_request_reviews: true`. The latter value is retained: GitHub's setting also controls whether Actions can create pull requests, which Release Please needs. This proposal adds no automatic PR approval or merge.

The reviewed payload and verification commands are:

```bash
gh api --method PUT repos/BPCE/apiora-studio/actions/permissions/workflow \
  --input .github/repository-settings/workflow-permissions.json
gh api repos/BPCE/apiora-studio/actions/permissions/workflow
```

The proposal in [main-protection.json](../../../.github/repository-settings/main-protection.json) requires pull requests, a successful `Quality gate` from GitHub Actions, an up-to-date branch and resolved conversations; it blocks force pushes and deletion and applies to admins. It requires zero approving reviews while the project effectively has one maintainer. The protection API returned HTTP 403 on 2026-10-16: an eligible plan or public repository is required. This payload has not been applied or accepted by GitHub. Recheck the current protection and check-run identity, and obtain explicit approval before applying it.

The global SHA-only action policy is prepared in [actions-permissions.json](../../../.github/repository-settings/actions-permissions.json), but not applied. GitHub documents an exception for reusable workflows, so the existing `./.github/workflows/` calls do not by themselves require conversion to `$/`. Verify the pinned `docker://` action's compatibility in a hosted run before activating this policy with explicit approval. Zizmor already checks external action pins in CI. The newer `$/` syntax remains unsupported by actionlint 1.7.12.

## Initial secret audit

The local full-history audit on 2026-10-16 produced six unverified URI findings in authentication unit tests at commits `9556676` and `c6e3511`. All used the reserved `git.example.com` domain and artificial credentials. No credential-provider API was contacted and no raw secret report was committed or uploaded.

The audit covers locally available Git history, not deleted remote references or copies outside this repository. New findings require individual review; there is no blanket exclusion for tests or historical files.

## Deferred application SAST

Opengrep 1.31.0 and Semgrep Community Edition 1.181.0 were tested with `ajinabraham/njsscan` rules at commit `4137df39e743e07e912a31ca7dab19633f40324a` (LGPL-3.0). Both ran 96 rules on 669 source files. Opengrep reported seven parse errors; Semgrep reported two, involving valid regular expressions for HTML comments. Their six findings require triage and are not six confirmed vulnerabilities: they concern Mermaid SVG insertion, a bounded JSON-detection regex, Bitbucket's standard token username, and three non-security UI identifiers generated with `Math.random()`.

The maintainer chose to defer SAST instead of adapting valid source code for the parser. No SAST gate, ignored source file or suppression was added. Re-evaluate parser support and rule coverage before enabling it; keep ERROR/WARNING findings and scan errors visible and test both vulnerable and safe examples. Existing lint, type checks, dependency scans, image scans and workflow security checks remain in place.

## Validation boundary

Historical local validation was performed on 2026-10-16. Each refreshed branch requires workflow validation and the final stack requires full application checks on the new main. These are local checks, not hosted acceptance.

## Integration refresh

The five local branches are being rebuilt on `aa42be7` (`v0.27.0`). Existing Dockerfile and Turbo changes from main are preserved. Repository-setting proposals belong to the workflow-security lot; action-version annotations belong to the Renovate lot, with annotations for the new monitoring workflow introduced alongside that workflow. The GitHub enterprise license-compliance feature remains a topic for BPCE administrators, outside this rollout. No push, bot installation or repository-setting change is part of this refresh.

October checks above are historical evidence. Refreshed checks must pass before publication; hosted PR, release-retry, fork, schedule and notification acceptance remain required.
