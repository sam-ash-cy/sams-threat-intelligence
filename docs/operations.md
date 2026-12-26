# Running the site: backups, monitoring and limits

How the hosted site is kept safe and watched. The launch checklist
that ticks these off is separate.

## Backups

A daily `pg_dump`, kept for 30 days off the host, and a restore tested before
launch and then each quarter.

With the site running from `compose.yaml` (`bun run site:up`):

```sh
bun run db:back-up              # writes backups/sti-<UTC time>.dump, deletes dumps over 30 days old
bun run db:test-restore         # makes a dump, restores it into a fresh database, compares, drops it
bun run db:test-restore backups/sti-2026-12-24T030000Z.dump   # tests one dump you already have
```

`db:test-restore` restores into a new `sti_restore_test` database on the same
server, compares the applied migrations and the Catalog's row counts with the
live database, then drops the test database. It exits non-zero when anything
differs. CI runs it against the Docker site on every pull request.

On the host, run the backup every day from cron or a systemd timer, then copy
the folder somewhere that is not the host (another machine or object storage),
for example:

```cron
30 3 * * * cd /srv/sams-threat-intelligence && sh scripts/back-up-database.sh /var/backups/sti && rclone copy /var/backups/sti remote:sti-backups
```

With a managed Postgres instead of the compose service, the same dump is
`pg_dump --format=custom --no-unlogged-table-data "$DATABASE_URL"`; use the
provider's own daily backups too if it has them. Never put the database URL on
a command line others can read, or in a log.

To restore for real: stop the site, create an empty database, run
`pg_restore --no-owner --exit-on-error --dbname=<new database> <dump>`, point
`DATABASE_URL` at it and start the site. Migrations newer than the dump are
applied at start.

A passing `db:test-restore` is recorded in the Admin audit log
(`database.restore-test`). `bun run launch:check` prints a note when no restore
test passed in the last 90 days: run one each quarter.

Both scripts log timestamped lines to stderr, and a line starting `FAILED` when
they stop with an error, so cron mail shows what went wrong.

Rate-limit counts (`rate_limits`) are left out of every dump: they are only
worth a minute.

## Monitoring

- `GET /health` answers `ok` when the server and the database respond. The
  Docker health check uses it; point the host's liveness check at it.
- `GET /health/sync` answers `{ healthy, freshness, failingOverADay }`, with
  status 503 when a Source has been failing for more than a day or the newest
  Sync is more than twice its interval old (the site's stale banner). Point an
  uptime monitor at it and send its alerts to the Admin. It names only Source
  IDs, never errors or upstream text. News feeds do not count: with hundreds of
  third-party feeds, one is often down. Look for those on `/status` or the
  Admin's Sources page.
- The Admin's Sources page (`/admin`) shows each Source's last success, error
  summary and failing-since, and has "Sync now".
- Logs keep no personal data: no IPs, passwords, cookies or keys.

## Logs

The server logs to stdout: one JSON line per entry in production,
a readable line in development. Read them with `bun run site:logs`, or
`docker compose logs site`. Docker keeps them in its `json-file` driver,
rotated at 10 MB, 5 files per container.

- `LOG_LEVEL` is `debug`, `info` (default), `warn` or `error`. At `debug` you
  also see `/health` and `/assets` requests and Sync details.
- Every request has one line with its method, route, status and `durationMs`,
  and an id that is also the `X-Request-Id` response header. Search for that
  id to find every line one request wrote.
- `component` says where a line came from: `server`, `http` (requests and the Admin), `sync`
  or `website` (errors from visitors' browsers, sent to `POST /api/client-errors`).
- Errors (`"level":"error"`) carry the error's name, message and stack.
- Secrets, cookies, emails and IP addresses are replaced with `[redacted]` or
  `[secret]` before a line is written.

To have errors sent to you, set `ERROR_REPORTING_DSN` to a Sentry-compatible
DSN (Sentry, GlitchTip or another that takes Sentry envelopes). Every `error`
line is then also sent, at most 30 a minute from the server and 10 from
visitors' browsers; when the service is down, the
site carries on and logs one line saying so.

## Shared rate limits

The public API's per-IP limit, the Admin login lockout and the "Sync now"
limits are counted in the `rate_limits` table, so every server instance shares
them. The table is `UNLOGGED`: a database crash resets the counts,
which is acceptable. Ended windows are deleted once a minute. If the database is
down, the per-IP limit lets requests through (there is nothing left to protect),
but the login lockout refuses every login.

## Behind a proxy or CDN

Set `TRUSTED_PROXY_IP_HEADER` to the header the proxy sets to the visitor's IP,
such as `CF-Connecting-IP`, and only when every request comes through that
proxy. Unset, the socket address is used; behind a proxy that is the
proxy's address, so every visitor shares one limit and anyone can lock the
Admin out. The server logs a warning at start when the Admin login is on and
the header is not set.

With Docker, put it and `ADMIN_PASSWORD_HASH` in a git-ignored `.env.site`
next to `compose.yaml`. Compose expands `$NAME` in that file, so wrap the hash
in single quotes: `ADMIN_PASSWORD_HASH='$argon2id$v=19$...'`. `SITE_URL` and
`SITE_INDEXING` come from the shell or `.env`; unset, the site runs at
`http://localhost:3000` with indexing off.

## Postgres settings

Migration 0026 turns `jit` off for the database (`ALTER DATABASE ... SET jit = off`):
on large Advisory lists JIT compiling added about 5 s and saved nothing. It is a database setting, not a connection parameter, so poolers such
as PgBouncer need no change. Only the database owner may set it: if the site's
role is not the owner, the migration skips it with a notice, and the owner runs
that statement once by hand. Check with `SHOW jit;`.
