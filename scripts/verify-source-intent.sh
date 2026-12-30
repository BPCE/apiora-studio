#!/usr/bin/env bash
# Run only in a clean CI checkout with Docker. All state belongs to this job.
set -euo pipefail
umask 077
test ! -e apps/backend/.env
test ! -e apps/backend/.env.secrets
scratch=$(mktemp -d)
cleanup() {
  if [[ -n ${frontend:-} ]]; then kill "$frontend" 2>/dev/null || true; fi
  if [[ -n ${review:-} ]]; then node scripts/modeling-review-environment.mjs stop "$review"; fi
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
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@127.0.0.1:5432/postgres"
export APIORA_S3_ENDPOINT=http://127.0.0.1:8333
touch apps/backend/.env apps/backend/.env.secrets
postgres=$(docker run -d -e POSTGRES_PASSWORD -p 127.0.0.1:5432:5432 postgres:16.14-alpine3.24@sha256:57c72fd2a128e416c7fcc499958864df5301e940bca0a56f58fddf30ffc07777)
storage=$(docker run -d -p 127.0.0.1:8333:8333 -e AWS_ACCESS_KEY_ID=test -e AWS_SECRET_ACCESS_KEY=test chrislusf/seaweedfs:4.59@sha256:99e4fa17c0e5e449e75faa67957a6216b4c342f9c5ab868474c25d5f028c3aef mini -dir=/data)
(cd apps/frontend && exec node_modules/.bin/ng serve --watch=false --host 127.0.0.1 --port 4270) &
frontend=$!
for i in {1..120}; do
  if docker exec "$postgres" pg_isready -U postgres >/dev/null && curl -fsS "$APIORA_S3_ENDPOINT/healthz" >/dev/null && curl -fsS http://127.0.0.1:4270/ >/dev/null; then break; fi
  sleep 1
done
kill -0 "$frontend"
node scripts/modeling-review-environment.mjs start >"$scratch/review.json"
review=$(node -p "require(process.argv[1]).directory" "$scratch/review.json")
for profile in core edges race conflict operations matrix; do
  node scripts/source-intent-live.mjs "$review/state.json" 4270 "$profile"
done
