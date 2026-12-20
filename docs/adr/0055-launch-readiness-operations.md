# Before launch: backups, monitoring, shared rate limits and a launch checklist

Status: Accepted. Details step 4 of ADR-0031 (the public MVP).

## Context

ADR-0031 lists hosting, rate-limit counts shared between server instances and the trusted proxy header before the site opens. The rate limit is per process today (ADR-0029), and nothing yet covers backups, monitoring or a single checklist for the launch.

## Decision

- **Shared rate limits in Postgres:** an `UNLOGGED` table of counters per key and window, with no new service (ADR-0038). Losing counts on a database restart is acceptable.
- **Trusted proxy header:** the client address is read from one configured header, set only by the host's proxy; without that configuration the socket address is used (ADR-0029).
- **Backups:** a daily `pg_dump` kept for 30 days off the host, and a restore tested before launch and then each quarter.
- **Monitoring:** `/healthz` (process and database), the Admin's Sources page (ADR-0051), and an alert to the Admin when a Source has been failing for more than a day or the newest Sync is twice its interval old (ADR-0016's stale banner). Logs keep no personal data (ADR-0022).
- **One launch checklist** in `docs/launch-checklist.md`, built from the ADRs: every Source's terms reviewed (ADR-0043), attribution and notices on the About page (ADR-0014), indexing switched on (ADR-0050), security testing done (ADR-0022), backups restored once, accessibility checked in light and dark modes (ADR-0016), and the shared rate limit and proxy header configured.

## Considered options

- **Redis for rate limits.** Rejected until Postgres measurably falls short: a second service to run and secure.
- **Launch without a restore test.** Rejected: an untested backup is not a backup.

## Consequences

The launch is one PR that flips the indexing switch and ticks the checklist; everything else lands before it.
