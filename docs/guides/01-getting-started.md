# Getting started

Install and run the stack from the root **[README](https://github.com/BPCE/apiora-studio/blob/main/README.md)**. This page is only what to do after `pnpm dev`.

## Open the studio

| | URL |
|--|-----|
| App | http://localhost:4200 |
| Admin | http://localhost:4200/admin/login |
| API | http://localhost:3000/v1 |

## Create a workspace

1. Sign in to admin with `ADMIN_EMAIL` and the password you hashed during install.
2. Create a workspace: name, team email, team password.
3. Go back to http://localhost:4200 and **Join workspace** with those team credentials.

You land on the studio hub. Create a REST API or import an OpenAPI file to start the journey (Info → Needs → Paths → Modeling → Security → Endpoints).

## Useful next steps

- Daily commands: [Development workflow](./02-development.md)
- API collection: [Bruno](./06-bruno.md)
- Docker / proxy: [INSTALL.md](https://github.com/BPCE/apiora-studio/blob/main/INSTALL.md)
