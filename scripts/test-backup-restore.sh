#!/bin/sh
# Restores a backup into a fresh database and checks it (ADR-0055), against
# the Postgres from `bun run site:up`:
#
#   bun run db:test-restore [dump]      # no dump: makes one first
#
# The dump is restored into a new `sti_restore_test` database next to the live
# one, then the migrations and Catalog row counts of both are compared. The
# test database is dropped afterwards. Exits non-zero when anything differs.
set -eu

dump="${1:-}"
if [ -z "$dump" ]; then
  dump=$(sh "$(dirname "$0")/back-up-database.sh" "$(mktemp -d)")
fi

psql() {
  docker compose exec -T postgres psql --username=sti --no-psqlrc --tuples-only --no-align \
    --set=ON_ERROR_STOP=1 "$@"
}
drop() { psql --dbname=postgres --command="DROP DATABASE IF EXISTS sti_restore_test" >/dev/null; }

drop
trap drop EXIT
psql --dbname=postgres --command="CREATE DATABASE sti_restore_test" >/dev/null
docker compose exec -T postgres \
  pg_restore --username=sti --dbname=sti_restore_test --no-owner --exit-on-error <"$dump"

# The Catalog changes only when the Admin edits it, so a running site does not
# change these counts between the dump and the check (Syncs write elsewhere).
counts="SELECT 'migrations', count(*) FROM drizzle.__drizzle_migrations
  UNION ALL SELECT 'categories', count(*) FROM categories
  UNION ALL SELECT 'vendors', count(*) FROM vendors
  UNION ALL SELECT 'products', count(*) FROM products
  UNION ALL SELECT 'identifiers', count(*) FROM identifiers"
live=$(psql --dbname=sti --command="$counts")
restored=$(psql --dbname=sti_restore_test --command="$counts")

if [ "$live" != "$restored" ]; then
  echo "Restore check failed: row counts differ." >&2
  echo "live:" >&2
  echo "$live" >&2
  echo "restored:" >&2
  echo "$restored" >&2
  exit 1
fi
case "$restored" in
  "migrations|0"*) echo "Restore check failed: no migrations in the restored database." >&2; exit 1 ;;
esac
echo "Restore check passed: $dump"
echo "$restored"
