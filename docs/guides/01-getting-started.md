# Getting started

Choose an installation path from the root **[README](https://github.com/BPCE/apiora-studio/blob/main/README.md)**:

- **Published Docker images:** Docker and Git are sufficient; Node.js and pnpm are not required on the host. Select one published release containing backend, frontend, linter and docs, then follow the configuration and startup commands in the README.
- **Source development:** install Node.js and pnpm, then follow [the source installation guide](https://github.com/BPCE/apiora-studio/blob/main/INSTALL.md#develop-from-source).

A merged release PR or draft release does not guarantee that its images exist.
Use the image links from the published release notes.

## Open the studio

| Service       | Published Docker images           | Source development                |
| ------------- | --------------------------------- | --------------------------------- |
| App           | http://localhost:8080             | http://localhost:4200             |
| Admin         | http://localhost:8080/admin/login | http://localhost:4200/admin/login |
| API           | http://localhost:3000/v1          | http://localhost:3000/v1          |
| Documentation | http://localhost:3001             | `pnpm docs:dev` (optional)        |

These are the default local ports. For a hosted deployment, use the URLs provided
by its operator.

## Create a workspace

1. Sign in to admin with `ADMIN_EMAIL` and the password you hashed during install.
2. Create a workspace: name, team email, team password.
3. Go back to the app URL above and **Join workspace** with those team credentials.

You land on the studio hub. Create a REST API or import an OpenAPI file to start the journey (Info → Needs → Paths → Modeling → Security → Endpoints).

## Useful next steps

- Daily commands: [Development workflow](./02-development.md)
- API collection: [Bruno](./06-bruno.md)
- Docker / proxy: [INSTALL.md](https://github.com/BPCE/apiora-studio/blob/main/INSTALL.md)
