# Getting started

Entry point: [Apiora Studio INSTALL](../../INSTALL.md).

## Prerequisites

- Node.js 24+
- pnpm 11 (`npm install -g pnpm@11.24.0`; do not use corepack)
- Docker (PostgreSQL for dev, Testcontainers for backend e2e)

## Develop

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
pnpm --filter @apiora/backend admin:hash-password 'your-password'
# Paste the bcrypt hash into apps/backend/.env.secrets as ADMIN_PASSWORD_HASH
# Set ADMIN_EMAIL, JWT_SECRET, and POSTGRES_PASSWORD
# Use the same Postgres password in DATABASE_URL inside apps/backend/.env
pnpm db:setup
pnpm dev
```

API: http://localhost:3000/v1. Frontend: http://localhost:4200.

No default admin password is shipped — generate your own hash before the first login.

## Run the container stack

As an alternative to the source-based development loop, use the same prepared environment files to run the production-style stack:

```bash
pnpm docker:check
pnpm docker:up
```

Frontend: http://localhost:8080. API: http://localhost:3000/v1. Stop the stack with `pnpm docker:down`.

## Next steps

1. [Development workflow](./02-development.md)
2. [Backend integration](./03-backend-integration.md)
3. [Frontend setup](./05-frontend-setup.md)
