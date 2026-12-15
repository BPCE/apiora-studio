<h1 align="center">
  <img src="./docs/assets/readme/apiora-studio-banner.png" width="100%" alt="Apiora Studio — Visual OpenAPI modeling, Swagger UI preview, Spectral linting and team guidelines.">
</h1>

<p align="center">
  <strong>Apiora Studio</strong> is an open-source, self-hosted API design studio by <a href="https://github.com/BPCE">BPCE</a>.<br>
  Model your API visually, edit the YAML and check your contract against your team's rules.
</p>

<p align="center">
  <a href="#api-design">API design</a> ·
  <a href="#modeling">Modeling</a> ·
  <a href="#endpoints">Endpoints</a> ·
  <a href="#security">Security</a> ·
  <a href="#run-spectral">Spectral</a> ·
  <a href="#guidelines">Guidelines</a> ·
  <a href="#run-apiora-locally">Installation</a> ·
  <a href="./docs/README.md">Documentation</a>
</p>

## API design

The form, code editor and Swagger UI share one OpenAPI document. In **Paths**, changing the **Action** for `GET /books` updates the operation summary in both the preview and the YAML.

<p align="center">
  <img src="./docs/assets/readme/api-design.gif" alt="The Library API in API Info, followed by a change to GET /books in Paths and the matching summary in Swagger UI and YAML.">
</p>

## Modeling

### Field types and constraints

The Library API stores `isbn` as a 13-character string. Clicking the type opens a menu of primitives, arrays, model references and composition options. **Field details** shows the description, example and length constraints. Marking the field as required adds `isbn` to the schema's `required` list.

<p align="center">
  <img src="./docs/assets/readme/field-types.gif" alt="Opening the type menu for isbn, inspecting its example and 13-character length constraints, and saving it as required.">
</p>

### Reorder properties

Drag the handle next to `isbn` and drop it below `author` in the `Book` model. Open **Code Editor** to see the new order in the YAML. The exported contract preserves that order.

<p align="center">
  <img src="./docs/assets/readme/reorder-properties.gif" alt="Moving isbn below author in the Book model, then locating isbn in the reordered YAML properties.">
</p>

### Schema composition

The `DigitalBook` schema combines the catalog metadata in `Book` with the access details in `DigitalAccess`. Select `allOf` and add a reference to each schema. A valid digital book must satisfy both schemas.

<p align="center">
  <img src="./docs/assets/readme/schema-composition.gif" alt="Selecting allOf for DigitalBook, then using the schema picker to add references to Book and DigitalAccess.">
</p>

Use `oneOf` when exactly one schema must match, or `anyOf` when at least one must match.

## Endpoints

`GET /books/{id}` takes a required path parameter, `id`. The response links to the `Book` schema for `200 OK`. The **Errors** tab lists `404` for a missing book.

<p align="center">
  <img src="./docs/assets/readme/endpoints.gif" alt="Inspecting the id path parameter, response and error definition for GET /books/{id}.">
</p>

## Security

The Library API uses `BearerAuth` by default. In **API Security**, add an `api-key` scheme named `CatalogKey` and set its header to `X-Catalog-Key`. Under `GET /books`, choose **Add security line** and select `CatalogKey`. Apiora saves the override automatically. `POST /loans` still inherits `BearerAuth`.

<p align="center">
  <img src="./docs/assets/readme/api-security.gif" alt="Creating CatalogKey for the X-Catalog-Key header and applying it to GET /books while POST /loans inherits BearerAuth.">
</p>

## Run Spectral

In **OAS Check**, choose a ruleset, paste an OpenAPI document and click **Check**. You can also use **Load file** to import a contract and run the check automatically. Apiora groups diagnostics by severity. Click a diagnostic with a source location to jump to the corresponding line in the YAML.

In this Library API example, the **Library standards** ruleset requires camelCase operation IDs. Spectral flags `list_books` on line 16.

<p align="center">
  <img src="./docs/assets/readme/spectral-check.gif" alt="Running Spectral in OAS Check, then clicking the naming error to select list_books on line 16.">
</p>

## Project diagnostics

Apiora queues a Spectral check when you save a new contract revision or change the project's ruleset. Open the **Linter** tab and filter the results by severity.

Here, switching to **Library standards** reveals the same naming error on `GET /books`. Click it to open **Endpoints** and highlight the **Operation ID** field containing `list_books`.

<p align="center">
  <img src="./docs/assets/readme/spectral-lint.gif" alt="Switching to Library standards, filtering for errors and jumping from the Spectral diagnostic to the highlighted Operation ID field for GET /books.">
</p>

## Guidelines

Search published **Guidelines** alongside the editor. In this example, the team's **Operation IDs** guide recommends `listBooks` for `GET /books`. Replace `list_books` with `listBooks` in the YAML and save. The next Spectral run clears the naming error. The unrelated warning and informational message remain visible.

<p align="center">
  <img src="./docs/assets/readme/guidelines.gif" alt="Finding Operation IDs in Guidelines, correcting list_books to listBooks in the code editor and confirming zero errors in Linter.">
</p>

## Review and export

- The **Problems** panel flags YAML and OpenAPI structure issues while you edit.
- **OAS Diff** compares parsed specifications, so formatting changes and reordered object keys do not appear as differences.
- **Export** downloads the OpenAPI contract as YAML.

## Run Apiora locally

| Installation    | Requirements                        | Instructions                                                           |
| --------------- | ----------------------------------- | ---------------------------------------------------------------------- |
| From source     | Node.js 24, pnpm 11, Docker and Git | [Set up the development environment](./INSTALL.md#develop-from-source) |
| Prebuilt images | Docker Engine, Compose v2 and Git   | [Run with Docker images](#run-with-docker-images)                      |

After startup, follow [Getting started](./docs/guides/01-getting-started.md) to create and join a workspace. Open **Projects** to create an OpenAPI 3.0 or 3.1 contract, or import an existing one.

## Run with Docker images

Use Docker Engine with Docker Compose v2 and Git. **Node.js and pnpm are not
required on the host.** The configuration below pulls prebuilt images from GHCR;
it does not compile the applications.

Use a [published release](https://github.com/BPCE/apiora-studio/releases) that lists **all four images** for the same version (backend, frontend, linter and docs). If none does, use the [source installation](./INSTALL.md#develop-from-source). The images target `linux/amd64`. ARM hosts need compatible emulation.

<details>
<summary><strong>Configure and start the Docker Compose stack</strong></summary>

### 1. Select a published release

Pin the version from the published release notes without the leading `v` for a repeatable installation. The `latest` tag follows successful publication. A draft release, a merged release PR or a change to `version.txt` does not guarantee that the images are available. The commands below use Bash or Zsh.

```bash
git clone --depth 1 https://github.com/BPCE/apiora-studio.git
cd apiora-studio
export APIORA_VERSION='REPLACE_WITH_PUBLISHED_VERSION' # Without the leading v.
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
```

### 2. Configure storage, rulesets and admin access

Edit the two environment files before starting the stack:

| File                        | Values to configure                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------- |
| `apps/backend/.env`         | PostgreSQL database/user, browser origins, S3 settings and the default ruleset source.                  |
| `apps/backend/.env.secrets` | `POSTGRES_PASSWORD`, a `JWT_SECRET` of at least 32 characters, `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH`. |

The included PostgreSQL and SeaweedFS services provide a single-host stack with
persistent volumes. Set matching S3 credentials in `.env.secrets`. For an existing
S3-compatible service, see [storage configuration](./INSTALL.md#local-postgresql-and-s3).
The backend runs in production mode: select a reviewed, full Git commit SHA for
`DEFAULT_RULESET_REF`, or mount a prepared local ruleset cache. See
[ruleset initialization](./INSTALL.md#initial-local-immutable-ruleset-activation).

If GHCR requires authentication, log in with `docker login ghcr.io` using an
account/token with permission to read the packages. An internal mirror can be
selected with `APIORA_IMAGE_REGISTRY`.

Generate the admin password hash with the backend image; Docker pulls that image
if it is not already present. The following commands work in Bash or Zsh and
read the password without echoing it or putting it in the command history:

```bash
printf 'Admin password: '
IFS= read -r -s APIORA_ADMIN_PASSWORD
printf '\n'
printf '%s' "$APIORA_ADMIN_PASSWORD" | docker run --rm --interactive --network none --entrypoint node \
  "${APIORA_IMAGE_REGISTRY:-ghcr.io/bpce}/apiora-studio-backend:$APIORA_VERSION" \
  -e 'const fs = require("node:fs"); const bcrypt = require("bcrypt"); const password = fs.readFileSync(0, "utf8"); if (!password) process.exit(1); console.log(bcrypt.hashSync(password, 10));'
unset APIORA_ADMIN_PASSWORD
```

Paste the hash into `ADMIN_PASSWORD_HASH` in `.env.secrets`, **inside single
quotes** so Compose preserves the `$` characters. Never commit secrets.

Once the environment files are complete, define a Compose command for this
terminal and pull the full stack:

```bash
compose() {
  docker compose -f compose.yaml -f compose.images.yaml \
    --env-file apps/backend/.env --env-file apps/backend/.env.secrets "$@"
}
compose pull
```

### 3. Start the stack

Read the engine identity from the **same linter image** that will run in Compose,
then share it with both the API and worker:

```bash
export APIORA_LINTER_ENGINE_ID="$(compose run --rm --no-deps -T linter --engine-id)"
compose config --quiet
compose up --detach --no-build --wait
compose ps
```

Compose runs database migrations before the API, waits for storage and API
readiness, and starts the linter consumer. The frontend proxies API requests to
the backend; the docs service serves the compiled documentation.

| Service       | URL                      |
| ------------- | ------------------------ |
| App           | http://localhost:8080    |
| API           | http://localhost:3000/v1 |
| Documentation | http://localhost:3001    |

Open [admin login](http://localhost:8080/admin/login) with the admin email and the
password you hashed. Create a workspace, then open the app and join it.

```bash
compose logs --follow backend linter frontend docs
compose down # Keeps PostgreSQL and S3 volumes.
```

Ports are bound to loopback. For a shared deployment, configure public origins,
TLS/reverse proxy, storage credentials and `DOCS_URL` for the browser-visible docs
address. Read the [deployment and upgrade notes](./INSTALL.md#published-images).

</details>

## Develop from source

Contributors need **Node.js 24**, **pnpm 11** and Docker. Follow
[the source installation guide](./INSTALL.md#develop-from-source) for package
installation, local services and the development commands.

## Contributing

See the [contribution guide](./CONTRIBUTING.md) and [architecture notes](./docs/architecture/README.md) to get started. The [installation guide](./INSTALL.md) covers commands, Docker, proxy and Git TLS settings. To report a vulnerability privately, follow the [security policy](./SECURITY.md).

Apiora Studio is licensed under the [Apache License 2.0](./LICENSE).
