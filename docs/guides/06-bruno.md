# Bruno (API client)

## Collection path

```text
apps/backend/bruno/
```

Contains `bruno.json` and `.bru` requests.

## Prerequisites

From the repository root:

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
pnpm --filter @apiora/backend admin:hash-password 'your-password'
# Complete POSTGRES_PASSWORD, JWT_SECRET, ADMIN_EMAIL, and ADMIN_PASSWORD_HASH
# Use the same Postgres password in DATABASE_URL inside apps/backend/.env
pnpm db:setup
pnpm dev:back
```

## Open the collection

### Desktop app

```bash
pnpm bruno:open
```

Or manually: **Open Collection** → select `apps/backend/bruno`.

### VS Code / Cursor extension

Use **Open Collection** and pick `apps/backend/bruno`.

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| Collection not found | Open `apps/backend/bruno`, not the monorepo root |
| Connection refused | Run `pnpm dev:back` |
| 401 / admin login fails | Check `apps/backend/.env` (`ADMIN_PASSWORD_HASH`, `JWT_SECRET`) |

## CLI

```bash
cd apps/backend/bruno
npx @usebruno/cli run admin/login.bru --env local
```
