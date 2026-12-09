# Backend integration tests (e2e)

From monorepo root:

```bash
pnpm test:back:e2e
```

Or from `apps/backend`:

```bash
pnpm test:e2e
```

Docker required (Testcontainers). All API E2E cases use SeaweedFS for persistent objects.

E2e lint uses a **bundled offline ruleset** (`support/fixtures/e2e-ruleset.yaml` via
`APIORA_RULESET_PATH` in `.env.test`). Catalogue import e2e uses a **local temp Git repo**
(`createLocalGitRulesetFixture`) so no `git clone` to GitHub or Bitbucket is required.

For **manual** admin import smoke tests against real public repos, see [Example public Git repos](../../../docs/tracking/backend/02-api-implemented.md#example-public-git-repos-manual-smoke-tests) in the tracking doc.

`globalSetup` runs in a separate Jest process, so workers cannot see its `process.env`. Pattern: committed `support/.env.test` (JWT, admin, `NODE_ENV`), then gitignored `support/.env.e2e.generated` with `DATABASE_URL`, `E2E_DATABASE_URL`, `E2E_POSTGRES_CONTAINER_ID`, and the built linter `APIORA_LINTER_ENGINE_ID` after the PostgreSQL and SeaweedFS containers start. The generated file also records the isolated S3 endpoint, bucket, local test credentials and container ID for teardown. `load-e2e-env.ts` loads `.env.test` then the generated file with `override`. Lint e2e specs spawn `apps/linter/dist/main.js --consume` against that identity. [Jest discussion](https://github.com/jestjs/jest/issues/7184).

Admin password for `loginAsAdmin`: `admin-test-password` (see `auth-e2e.ts`).
