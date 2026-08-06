# Getting started

Entry point: [Apiora Studio INSTALL](../../INSTALL.md).

## Prerequisites

- Node.js 24+
- pnpm 9 (`npm install -g pnpm@9.15.9`; do not use corepack)
- Docker (PostgreSQL for dev, Testcontainers for backend e2e)

## Develop

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
pnpm --filter @apiora/backend admin:hash-password 'your-password'
# Paste the bcrypt hash into apps/backend/.env.secrets as ADMIN_PASSWORD_HASH
pnpm db:setup
pnpm dev
```

API: http://localhost:3000/v1. Frontend: http://localhost:4200.

No default admin password is shipped — generate your own hash before the first login.

## Frontend production image

```bash
docker build -f apps/frontend/Dockerfile -t apiora-frontend:local .
```

## Next steps

1. [Development workflow](./02-development.md)
2. [Backend integration](./03-backend-integration.md)
3. [Frontend setup](./05-frontend-setup.md)
