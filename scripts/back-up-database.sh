#!/bin/sh
# Backs up the site's Postgres database from `bun run site:up`:
#
#   bun run db:back-up [folder]         # default folder: backups/
#
# Writes one pg_dump file (custom format) named for the time in UTC, prints its
# path, and deletes dumps in that folder older than 30 days. Rate-limit counts
# are left out: they are only worth a minute. Run it daily (cron or a systemd
# timer) and copy the folder off the host; docs/operations.md says how.
set -eu

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) back-up: $*" >&2; }
partial="" # this run's half-written dump, once there is one
on_exit() {
  status=$?
  [ "$status" -eq 0 ] && return
  log "FAILED (exit $status)"
  [ -z "$partial" ] || rm -f "$partial"
}
trap on_exit EXIT

dir="${1:-backups}"
mkdir -p "$dir"
file="$dir/sti-$(date -u +%Y-%m-%dT%H%M%SZ).dump"
# Write then rename, so a failed dump never looks like a good one.
partial="$file.partial"
docker compose exec -T postgres \
  pg_dump --username=sti --dbname=sti --format=custom --no-unlogged-table-data >"$partial"
mv "$partial" "$file"
log "wrote $file ($(wc -c <"$file" | tr -d ' ') bytes)"
find "$dir" -name 'sti-*.dump' -mtime +30 -delete
echo "$file"
