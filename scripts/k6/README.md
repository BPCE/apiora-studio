# k6 load tests (local prod-like stack)

Simulate concurrent workspace users saving specs so Spectral runs under CPU/RAM limits similar to production.

## 1. Install k6 (Mac)

```bash
brew install k6
```

## 2. Start Docker with prod-like limits

From the repo root (uses `compose.yaml` + `compose.loadtest.yaml`):

```bash
pnpm docker:up:loadtest
```

Defaults: backend **2 CPU / 2 GiB**. Override if you want to replay the old prod profile:

```bash
LOADTEST_BACKEND_CPUS=0.5 LOADTEST_BACKEND_MEMORY=1g pnpm docker:up:loadtest
```

Stack URLs:

| Service | URL |
|---------|-----|
| Frontend | http://localhost:8080 |
| API | http://localhost:3000/v1 |

Stop with `pnpm docker:down`.

## 3. Run the lint load test

Le script **crée un projet REST tout seul** pendant `setup` (login → `POST /v1/projects`).  
Tu n’as besoin que d’un compte workspace :

```bash
k6 run \
  -e BASE_URL=http://127.0.0.1:3000 \
  -e EMAIL='your-workspace@example.com' \
  -e PASSWORD='your-password' \
  scripts/k6/lint-load.js
```

Optionnel : réutiliser un projet existant avec `-e PROJECT_ID=…`.

Autres knobs :

```bash
-e VUS=10 -e DURATION=3m -e LINT_TIMEOUT_MS=120000
```

While it runs, in another terminal:

```bash
docker stats
pnpm docker:logs
```

## What success looks like

- `http_req_failed` low (threshold `< 5%`)
- few/no `lint_timeouts`
- backend container not OOMKilled; CPU can spike but API stays responsive
- `lint_ready_ms` p95 stays reasonable for a small spec

## What this does / does not cover

| Covers | Does not cover |
|--------|----------------|
| Concurrent `PUT /spec` + Spectral workers | OpenShift network / multi-pod |
| CPU/RAM capped like a pod | Real prod data volume |
| Poll `GET /lint` until a fresh `lintedAt` | Browser / Ace UI cost |

Do **not** point this script at production.
