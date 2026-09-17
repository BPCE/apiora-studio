# Security Policy

## Reporting a vulnerability

Do **not** open a public GitHub issue for security vulnerabilities.

Report them privately through **GitHub Security Advisories**:
[Report a vulnerability](https://github.com/BPCE/apiora-studio/security/advisories/new).

Please include a description of the issue, steps to reproduce, affected versions, and any proof-of-concept you can share privately.

We will acknowledge reports as soon as we can and keep you informed of the status.

## Supported versions

Security fixes are applied on the latest released version of Apiora Studio (`main` and the current GitHub release). Older tags are not patched separately.

## Operational notes

- Never commit `.env` or `.env.secrets`. Use the committed `.env.example` / `.env.secrets.example` files as templates.
- Do not ship default admin credentials. Generate `ADMIN_PASSWORD_HASH` locally (`pnpm --filter @apiora/backend admin:hash-password`).
- Product security design (JWT, tenant isolation, storage paths) is documented in [`docs/architecture/07-security-and-deployment.md`](./docs/architecture/07-security-and-deployment.md) and [`apps/backend/docs/06-security-and-operations.md`](./apps/backend/docs/06-security-and-operations.md).
