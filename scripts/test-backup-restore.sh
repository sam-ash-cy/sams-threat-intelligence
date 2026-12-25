#!/bin/sh
# Restores a backup into a fresh database and checks it, against
# the Postgres from `bun run site:up`:
#
#   bun run db:test-restore [dump]      # no dump: makes one first
#
# The dump is restored into a new `sti_restore_test` database next to the live
# one, then the migrations and Catalog row counts of both are compared. The
# test database is dropped afterwards. Exits non-zero when anything differs.
set -eu

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) restore-test: $*" >&2; }
trap 'status=$?; [ "$status" -eq 0 ] || log "FAILED (exit $status)"' EXIT

dump="${1:-}"
# A dump made here is a full copy of the database: removed when the test ends.
made=""
if [ -z "$dump" ]; then
  made=$(mktemp -d)
  trap 'status=$?; rm -rf "$made"; [ "$status" -eq 0 ] || log "FAILED (exit $status)"' EXIT
  dump=$(sh "$(dirname "$0")/back-up-database.sh" "$made")
fi

psql() {
  docker compose exec -T postgres psql --username=sti --no-psqlrc --tuples-only --no-align \
    --set=ON_ERROR_STOP=1 "$@"
}
drop() { psql --dbname=postgres --command="DROP DATABASE IF EXISTS sti_restore_test" >/dev/null; }

log "restoring $dump into sti_restore_test"
drop
trap 'status=$?; [ -z "$made" ] || rm -rf "$made"; drop || true; [ "$status" -eq 0 ] || log "FAILED (exit $status)"' EXIT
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
# Recorded in the live database, so `bun run launch:check` can warn when the
# quarterly test is overdue. It also shows in the Admin audit log.
psql --dbname=sti --command="INSERT INTO admin_audit (action, target, after)
  VALUES ('database.restore-test', 'sti', '{\"result\":\"passed\"}')" >/dev/null
log "passed"
echo "Restore check passed: $dump"
echo "$restored"
