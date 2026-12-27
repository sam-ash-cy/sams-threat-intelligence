#!/bin/sh
# Stops `bun run site:up` and `pg:up` from starting Postgres 19 on a new, empty
# volume while the Postgres 17 data has not been moved. Reads only.
set -eu

project="${COMPOSE_PROJECT_NAME:-sams-threat-intelligence}"
volumes=$(docker volume ls --quiet)
has() { printf '%s\n' "$volumes" | grep -Fqx "${project}_$1"; }

if has postgres-data && ! has postgres-19-data; then
  cat >&2 <<'MESSAGE'
Not started: your data is in the Postgres 17 volume, and this version runs Postgres 19,
which would start empty. Your data is safe. Move it first: docs/operations.md,
"Upgrade Postgres". To start empty on purpose, run `docker compose up -d --wait postgres`
once, then this command again.
MESSAGE
  exit 1
fi
