# Bruno (API client)

## Collection path

```text
apps/backend/bruno/
```

Contains `bruno.json` and `.bru` requests.

## Prerequisites

Install from the root **[README](https://github.com/BPCE/apiora-studio/blob/main/README.md)**, then keep the API running (`pnpm dev` or `pnpm dev:back`).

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
| 401 / admin login fails | Check `apps/backend/.env.secrets` (`ADMIN_PASSWORD_HASH`, `JWT_SECRET`) |

## CLI

```bash
cd apps/backend/bruno
npx @usebruno/cli run admin/login.bru --env local
```
