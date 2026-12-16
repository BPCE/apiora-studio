# Scripts

Utility scripts for local development and stress testing.

YAML fixtures written under `scripts/` are **gitignored**. Keep the generators in the repo and regenerate locally when needed.

## k6 lint load test (isolated local target)

See **[k6/README.md](./k6/README.md)** for:

1. Build the backend and linter using the commands in the guide.
2. `pnpm k6:local` (1 VU, 3 saves, dedicated PostgreSQL/S3 and primary Piscina).
3. Review this functional validation before running higher load levels.

Do not run against production.

## Small lists fixture

`generate-orders-with-lists.py` builds a short OpenAPI 3.0 contract to test array modeling:

- `Order.items`: array of `LineItem` objects
- `Order.extraCharges`: array of inline objects
- `POST /orders/batch` and `GET /orders`: body/response that are arrays of `Order`

### Generate

Requires Python 3:

```bash
python3 scripts/generate-orders-with-lists.py
```

This writes `scripts/orders-with-lists.yaml`.

### Use

1. Generate the YAML with the command above.
2. In Apiora Studio, open **Import OpenAPI** and select `scripts/orders-with-lists.yaml`.

## Orders with multiple endpoint errors

`generate-orders-with-errors.py` builds a short OpenAPI 3.0 contract where each operation declares **several** 4xx/5xx responses (for Endpoints > Errors).

- `GET /orders`: 400, 401, 403, 500
- `POST /orders`: 400, 409, 422
- `GET /orders/{orderId}`: 400, 404, 410

### Generate

Requires Python 3:

```bash
python3 scripts/generate-orders-with-errors.py
```

This writes `scripts/orders-with-errors.yaml`.

### Use

1. Generate the YAML with the command above.
2. In Apiora Studio, open **Import OpenAPI** and select `scripts/orders-with-errors.yaml`.
3. Open **Endpoints** → select an operation → **Errors**: every error HTTP code from the YAML must appear in the table.

## Admin guideline Markdown sample

`guideline-idempotency-sample.md` is a committed Markdown fixture for **Admin → Guidelines → New guideline → Import**.

It covers:

- headings, lists, tables
- HTML tags (`pre`, `br`, `code`, `div`, links)
- a Mermaid flowchart fence

### Use

1. Open **Admin → Guidelines → New guideline**.
2. Click **Import** and select `scripts/guideline-idempotency-sample.md`.
3. Confirm the guideline is created and appears in the catalogue (modals close, toast shown).
4. Open it from the list: HTML, lists, and Mermaid must render.

## Small OpenAPI 3.0.1 lists fixture

`generate-orders-with-lists-oas301.py` is the same Orders contract with `openapi: 3.0.1` (a 3.0 patch line). Use it to check import of non-`3.0.3` OpenAPI 3.0 files.

### Generate

Requires Python 3:

```bash
python3 scripts/generate-orders-with-lists-oas301.py
```

This writes `scripts/orders-with-lists-oas301.yaml`.

### Use

1. Generate the YAML with the command above.
2. In Apiora Studio, open **Import OpenAPI** and select `scripts/orders-with-lists-oas301.yaml`.
3. Confirm the project shows **OAS 3.0** (spec version `3.0.1`).

## Small Swagger 2.0 lists fixture

`generate-orders-with-lists-swagger2.py` is the same Orders contract as Swagger 2.0 (`definitions`, `in: body`, `host` / `basePath`). Use it to check import → journey → export stays `swagger: "2.0"`.

### Generate

Requires Python 3:

```bash
python3 scripts/generate-orders-with-lists-swagger2.py
```

This writes `scripts/orders-with-lists-swagger2.yaml`.

### Use

1. Generate the YAML with the command above.
2. In Apiora Studio, open **Import OpenAPI** and select `scripts/orders-with-lists-swagger2.yaml`.
3. Walk Info / Paths / Modeling / Security / Endpoints, then export: the file must still be Swagger 2.0 (`definitions`, not `components`).

## Small OpenAPI 3.1 lists fixture

`generate-orders-with-lists-oas31.py` is the same Orders contract as OpenAPI **3.1.0** (`openapi: 3.1.0`, `examples` instead of `example` where relevant). Use it to check create/import of OAS 3.1 with the existing journey inputs.

### Generate

Requires Python 3:

```bash
python3 scripts/generate-orders-with-lists-oas31.py
```

This writes `scripts/orders-with-lists-oas31.yaml`.

### Use

1. Generate the YAML with the command above.
2. In Apiora Studio, open **Import OpenAPI** and select `scripts/orders-with-lists-oas31.yaml`.
3. Confirm the project shows **OAS 3.1** and the journey still uses the same Info / Modeling / Endpoints fields as 3.0.

## Large Petstore OpenAPI fixture

`generate-petstore-large.py` builds a Petstore-style OpenAPI 3.0 YAML with **more than 10 000 lines**, useful for testing large contract import and editor load.

### Generate

Requires Python 3:

```bash
python3 scripts/generate-petstore-large.py
```

This writes `scripts/petstore-large-10k.yaml` (about 2 MB / ~82 000 lines).

### Use

1. Generate the YAML with the command above.
2. In Apiora Studio, open **Import OpenAPI** and select `scripts/petstore-large-10k.yaml`.
3. Confirm import and project load complete without `request entity too large` or an empty orphan project.
