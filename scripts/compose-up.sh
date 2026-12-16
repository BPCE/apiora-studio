#!/usr/bin/env bash
set -euo pipefail

compose=(docker compose --env-file apps/backend/.env --env-file apps/backend/.env.secrets)
"${compose[@]}" build backend linter frontend
engine_id="$("${compose[@]}" run --rm --no-deps -T linter --engine-id)"
if [[ ! "$engine_id" =~ ^spectral-piscina-v1:[0-9a-f]{64}$ ]]; then
  echo 'The Compose linter image did not report a valid engine identity.' >&2
  exit 1
fi
export APIORA_LINTER_ENGINE_ID="$engine_id"
"${compose[@]}" up --detach --no-build --remove-orphans "$@"
