# Phase 5 — local observation preparation, 5 November 2026

**Observation of real contracts did not start. No additional parity demonstrated.** Checks covered configuration, local services and project metadata only. No user contract or diagnostic was exported.

## Checks performed

- Local configuration read without displaying secrets: PostgreSQL `localhost:5432`, database `apiora`. No explicit S3 configuration, shadow fingerprint or project cohort (`APIORA_LINTER_SHADOW_PROJECT_IDS`, `APIORA_S3_PROJECT_IDS`) in workstation configuration.
- Docker context `desktop-linux`, local Unix socket. Apiora PostgreSQL 16.14, backend and frontend containers active; no active SeaweedFS container. No other Docker project inspected.
- Backend: `GET http://127.0.0.1:3000/v1/health/ready` returns **200**. SeaweedFS: `GET http://127.0.0.1:8333/healthz` fails with **ECONNREFUSED**. The `apiora-dev` bucket, immutable objects and hashes therefore could not be checked.
- PostgreSQL inspected under `BEGIN READ ONLY`: five projects; application tables present: `guidelines`, `info_extensions`, `project_lint_state`, `projects`, `rulesets`, `workspaces`. `projects.spec_revision`, `project_spec_revisions`, `ruleset_versions` and `lint_jobs` absent. Workstation PostgreSQL connection also checked read-only: `to_regclass('public.lint_jobs')` returns NULL and reading that relation produces SQLSTATE **42P01**.
- Existing compiled command `node apps/linter/dist/main.js --engine-id`: passed. Present distribution identity: `spectral-piscina-v1:78c70d589bcd23b10a940235787b33036e783fa3b73df793625aafa4258d8223`. This read is not a new certification of a source-based build.
- Existing `--compare b6b4d2b1-1a30-42e5-a650-a40292b6d31f` command, using the local connection and candidate identity: **exit code 1**, `linter-failed` event, `quality: failed`. Required shadow schema absent. This command failure is neither a failed contract analysis nor a parity result.
- The `--consume` consumer was not started: required tables and S3 unavailable. No job created, claimed or published. These checks **do not validate** shadow operation on this development stack; previous isolated tests are not presented as observation of real contracts.

## Local inventory and eligibility

| Local project (metadata only)    | UUID                                   | Available indication                   |
| -------------------------------- | -------------------------------------- | -------------------------------------- |
| k6 Load Spec 7-57-1791991168162  | `65baa87b-8bdf-453f-a08f-8939122fb90b` | Name matches the k6 load generator     |
| k6 Load Spec 8-28-1791990228456  | `740aa16e-6384-4fe4-a3c3-38df7abf86b3` | Name matches the k6 load generator     |
| k6 Load Spec 10-28-1791990550659 | `7c92fe60-3737-44da-aab5-eb4b35b46a85` | Name matches the k6 load generator     |
| Orders with errors               | `b6b4d2b1-1a30-42e5-a650-a40292b6d31f` | Name of a repository-generated example |
| Orders with lists                | `bfe63b50-8e5f-417a-bcb6-1028c2f0c346` | Name of a repository-generated example |

Documentary matches: `scripts/k6/lint-load.js`, `scripts/generate-orders-with-errors.py`, `scripts/generate-orders-with-lists.py` and `scripts/README.md`. These are name-based indications, not verification of contract bytes or origin. No project was identified as a real contract explicitly authorized for this observation. Examples are not substituted for the requested real sample.

## Comparison summary

**Real analysis pairs executed: 0.** No identical, different, not-comparable, degraded or failed result to classify. The five projects are not counted as five comparisons: no primary/shadow pair exists in a local schema supporting comparison.

Per-project execution identities (revision, YAML SHA-256, BPCE bundle version/hash, generation, linked jobs, quality and actually executed policy) are **unavailable**. Expected policy remains `studio-v1`, protocol 1, and legacy identity contract `spectral-legacy-v1`; their execution by the running backend was not certified. No diagnostics or position discrepancy demonstrated. The six previously approved synthetic references remain a separate result.

## Preparation required before retrying

1. Supply or identify two to three local real OpenAPI contracts authorized for testing, anonymized if necessary, with exact project UUIDs and confirmed origin. Choose different profiles (business validation, security/documentation, Apiora extensions) without relabelling fixtures as real contracts.
2. Prepare the existing stack without new infrastructure: `pnpm docker:db:up` starts PostgreSQL and SeaweedFS with the declared persistent volume; `pnpm docker:ps` checks services. Then check `/healthz`, bucket `apiora-dev` and a write/read through the existing adapter. These operations were not performed during this interrupted observation.
3. Before migrating existing development data, preserve it and prepare a dedicated local copy if necessary. Apply approved additive migrations through **the backend only** (`pnpm db:migrate`), then use a backend rebuilt from approved sources. No migration or backend restart was performed here.
4. Have a complete immutable BPCE version in S3 selected for the cohort, from approved local sources. No Git download or remote BPCE access for this preparation. Avoid uncontrolled promotion affecting other projects.
5. Rebuild the linter using existing tooling, read its `--engine-id` and configure that exact `APIORA_LINTER_SHADOW_ENGINE_ID` in backend and consumer. Configure local S3 explicitly; set only authorized UUIDs in backend `APIORA_S3_PROJECT_IDS` and `APIORA_LINTER_SHADOW_PROJECT_IDS`. A shadow cohort does not automatically migrate storage.
6. Create new revisions/snapshots through the existing save flow, allow the legacy scheduler to publish complete results, and run `pnpm --filter @apiora/linter start --consume` for observation. Then read `pnpm --filter @apiora/linter start --compare UUID1 UUID2`. Require matching snapshot/bundle/policy identities before conclusions about raw, Studio, duplicate or position parity.

Pagination remains deferred; the current report is bounded to 25 pairs. No configuration, BPCE rule, code, development data, infrastructure or user-facing v2 publication changed. Only this report was added. No remote BPCE or production environment accessed; no commit or push.
