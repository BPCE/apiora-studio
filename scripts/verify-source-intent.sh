#!/usr/bin/env bash
# Run only in a clean CI checkout with Docker. All state belongs to this job.
set -euo pipefail
umask 077
mode=${1:-regression}
case "$mode" in
  regression|source|playwright|live|coordination|transport|hardening|performance) ;;
  *) exit 2 ;;
esac
test ! -e apps/backend/.env
test ! -e apps/backend/.env.secrets
scratch=$(mktemp -d)
cleanup() {
  if [[ -n ${frontend:-} ]]; then kill "$frontend" 2>/dev/null || true; fi
  if [[ -n ${review:-} ]]; then
    node scripts/modeling-review-environment.mjs stop "$review"
    if [[ $review =~ ^/tmp/apiora-modeling-review-[a-f0-9]{32}$ ]]; then rm -rf "$review"; fi
  fi
  if [[ -n ${postgres:-} ]]; then docker rm -fv "$postgres" >/dev/null; fi
  if [[ -n ${storage:-} ]]; then docker rm -fv "$storage" >/dev/null; fi
  rm -f apps/backend/.env apps/backend/.env.secrets
  rm -rf "$scratch"
}
trap cleanup EXIT
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
export JWT_SECRET=$(openssl rand -hex 32)
export ADMIN_EMAIL=review@example.test
export ADMIN_PASSWORD_HASH=$(cd apps/backend && node -p "require('bcrypt').hashSync(require('node:crypto').randomUUID(),10)")
touch apps/backend/.env apps/backend/.env.secrets
postgres=$(docker run -d -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:16.14-alpine3.24@sha256:57c72fd2a128e416c7fcc499958864df5301e940bca0a56f58fddf30ffc07777)
storage=$(docker run -d -p 127.0.0.1::8333 -e AWS_ACCESS_KEY_ID=test -e AWS_SECRET_ACCESS_KEY=test chrislusf/seaweedfs:4.59@sha256:99e4fa17c0e5e449e75faa67957a6216b4c342f9c5ab868474c25d5f028c3aef mini -dir=/data)
pg_port=$(docker port "$postgres" 5432/tcp | cut -d: -f2)
s3_port=$(docker port "$storage" 8333/tcp | cut -d: -f2)
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:${pg_port}/postgres"
export APIORA_S3_ENDPOINT=http://127.0.0.1:${s3_port}
for i in {1..120}; do
  if docker exec "$postgres" pg_isready -U postgres >/dev/null && curl -fsS "$APIORA_S3_ENDPOINT/healthz" >/dev/null; then break; fi
  sleep 1
done
docker exec "$postgres" pg_isready -U postgres
curl -fsS "$APIORA_S3_ENDPOINT/healthz" >/dev/null
node scripts/modeling-review-environment.mjs start >"$scratch/review.json"
review=$(node -p "require(process.argv[1]).directory" "$scratch/review.json")
export APIORA_REVIEW_STATE="$review/state.json"
case "$mode" in
  coordination)
    node scripts/angular-performance-audit.mjs "$APIORA_REVIEW_STATE" provision
    node scripts/revision-coordination-live.mjs "$APIORA_REVIEW_STATE"
    exit 0
    ;;
  transport) node scripts/revision-coordination-live.mjs "$APIORA_REVIEW_STATE" transport; exit 0 ;;
  hardening) node --expose-gc --max-old-space-size=640 scripts/revision-coordination-live.mjs "$APIORA_REVIEW_STATE" hardening; exit 0 ;;
esac

if [[ $mode == performance ]]; then
  mkdir benchmark-results
  audit() {
    local name=$1 suite=$2
    shift 2
    node scripts/angular-performance-audit.mjs "$review/state.json" apps/frontend/dist/frontend "$suite" "benchmark-results/$name.json" "$@"
  }
  cases=()
  for lines in 1000 3000 10000 19999 20000 20001 30000 50000; do
    for version in 2.0 3.0.3 3.1.0; do cases+=("$lines:$version"); done
  done
  for lines in 20000 20001 30000 50000 100000; do cases+=("$lines:3.1.0:sparse"); done
  audit matrix cycle "${cases[@]}"
  audit limits limits A
  audit boundary boundary B
  audit repeat repeat A 20000
  audit transfer transfer A 20000
  audit interactions interactions A 3000
  audit business business A 20000
  audit memory memory sw 10000 tabs
  exit 0
fi

(cd apps/frontend && exec node_modules/.bin/ng serve --watch=false --host 127.0.0.1 --port 4200) &
frontend=$!
for i in {1..120}; do
  kill -0 "$frontend"
  if curl -fsS http://127.0.0.1:4200/ >/dev/null; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:4200/ >/dev/null
export E2E_SKIP_WEBSERVER=1 E2E_PORT=4200 E2E_BASE_URL=http://127.0.0.1:4200
if [[ $mode == live || $mode == regression ]]; then
  YAML_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/yaml-ast-final-review-live.mjs "$APIORA_REVIEW_STATE"
  MODELING_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/modeling-review-live.mjs "$APIORA_REVIEW_STATE"
  MODELING_SCHEMA_FRONTEND_URL=$E2E_BASE_URL node scripts/modeling-schema-compatibility-live.mjs "$APIORA_REVIEW_STATE"
  PATHS_REVIEW_FRONTEND_URL=$E2E_BASE_URL node scripts/paths-review-live.mjs "$APIORA_REVIEW_STATE"
fi
if [[ $mode == source || $mode == regression ]]; then
  for profile in edges race conflict operations matrix; do
    node scripts/source-intent-live.mjs "$APIORA_REVIEW_STATE" 4200 "$profile"
  done
fi
if [[ $mode == playwright || $mode == regression ]]; then
  export BENCHMARK_SESSIONS="$scratch/sessions.json"
  node scripts/source-intent-live.mjs "$APIORA_REVIEW_STATE" 4200 core
  pnpm --filter @apiora/frontend exec playwright test --forbid-only --retries=0 --reporter=list,../../scripts/require-playwright.mjs
fi
