# Logging, error reporting and the quarterly restore reminder

Status: Accepted. Extends ADR-0022 (nothing secret or personal is logged) and ADR-0055 (backups and the quarterly restore test).

## Context

When something went wrong, the server said little: a few `console.error` calls, Sync lines as plain strings, and nothing for errors in visitors' browsers. Docker kept the site's stdout in an unbounded file. The restore test was due each quarter, but nothing said when it last passed.

## Decision

- **One logger** in `@sti/core` (`createLogger`): levels `debug`, `info`, `warn`, `error`, set by `LOG_LEVEL` (default `info`). It writes one JSON line per entry when `NODE_ENV=production` and a readable line otherwise. `child({ component, ... })` adds fixed fields. It stays runtime-neutral (ADR-0019).
- **Nothing secret or personal in a log line.** Every field goes through `redactLogValue`: a `Secret` prints as `[secret]`; keys named like token, password, secret, authorization, cookie, session, DSN, API key, key, email or IP become `[redacted]`; emails, IPv4 addresses, URL passwords and a failed query's `params:` in text are masked. Errors keep their name, message and stack.
- **Requests.** Every request gets an id (a valid incoming `X-Request-Id`, or a new UUID, echoed back) and one line: method, route pattern, path, status, duration. 5xx lines are `warn`, and the error handler logs the error with its stack at `error`. `/health` and `/assets` lines are `debug`. Route code logs through `requestLog(c)`, so its lines carry the request id.
- **Key points logged:** server start with a config summary (no secrets), database open and migrations, each Sync run per Source (started, outcome, records, duration), Advisory rebuilds with their counts and failures, Admin sign-in, failed logins and lockouts, Admin Sync audit failures, rate-limit hits (once a minute per limit), the limiter's own failures, failed sync health checks, page heads not read from the database, unhandled rejections, uncaught exceptions and shutdown. The backup and restore scripts log timestamped lines to stderr.
- **Docker logs** stay on stdout. Compose uses the `json-file` driver with rotation (10 MB times 5 files) for the site and Postgres.
- **Error reporting is optional.** With `ERROR_REPORTING_DSN` (a Sentry-compatible DSN, read as a `Secret`), every `error` entry is also sent as a Sentry envelope over `fetch`. The sender never waits in a request, times out after 5 s, sends at most 30 server errors and 10 website errors a minute, so browser reports cannot crowd out the server's, and 5 at once. It logs its own failures to stdout only, never back to itself. After an unhandled rejection or uncaught exception the server logs it, waits 2 s for the report to go, and exits with code 1.
- **Browser errors.** The website reports `window` errors, unhandled rejections and React render errors (React 19's root error hooks) to `POST /api/client-errors`: zod-checked, 8 KB at most, 10 a minute per IP, 10 per page load. The server logs each one at `error` with component `website`, so it reaches the DSN too. No cookies are sent with it.
- **Restore reminder.** A passing `bun run db:test-restore` records a `database.restore-test` row in `admin_audit`. `bun run launch:check` prints a note when none is recorded or the last one is over 90 days old.

Two small follow-ups ride along, both extending ADR-0050 and ADR-0067:

- **Real 404s.** An unknown page, or a Product, Vendor, Category or Advisory that does not exist, still gets the website (its router shows the not-found page), but with HTTP 404, so crawlers and monitors see it. Every page also names a plain `og-image.png` and the `twitter:card` tags.
- **Suggestions housekeeping.** The Admin can reject up to 100 Suggestions in one request (`POST /api/admin/review/suggestions/reject`), one audit row each. Suggestions decided over 180 days ago are deleted on the Sync path, at most once a day; their audit rows stay.

## Considered options

- **The Sentry SDK.** Rejected: a large dependency for one HTTP post, and it patches globals. The envelope format is small and stable.
- **A log library such as pino.** Rejected: our needs fit in one small file, and `packages/core` must stay runtime-neutral.
- **A `LOG_FORMAT` setting.** Rejected for now: production always wants JSON, development always wants readable lines.
- **Keep the restore time in a file on the host.** Rejected: `launch:check` runs in the container and would not see it; `admin_audit` is already the record of what was done.

## Consequences

`docs/operations.md` says where the logs are and how to read them. Tests cover redaction, level filtering, the request line, the client-errors endpoint and a sender that fails quietly. The `bun run sync` command logs to stdout only and does not send to the DSN.
