# `runSources` syncs Sources concurrently, never two on one host

Status: Accepted. Supersedes ADR-0023's "`runSources` runs Sources one after another".

## Context

`bun run sync` ran every Source one after another and printed nothing until a Source ended. Most of a Sync is waiting on the network, so a full run took as long as all Sources added up.

## Decision

- **`runSources` runs up to `concurrency` Sources at once** (a `SyncSettings` value, default 4). Outcomes come back in input order, and one Source failing never stops the others.
- **Sources that share a host run one after another.** Each Source's rate limiter counts only its own requests, so two Sources on one host (for example `cve-list` and `csaf-cisa-ics` on `raw.githubusercontent.com`, or many feeds on one site) could together break the host's limit. `groupBySharedHost` puts Sources whose `allowedHosts` overlap, directly or through a third Source, into one lane; lanes run concurrently.
- **Leases, cancellation and the Advisory rebuild are unchanged:** each Source still takes its own lease, the abort signal reaches every Sync, and `bun run sync` rebuilds Advisories once after all Sources.
- **Progress lines:** a running Sync logs `<id>: running, N requests, M records stored, S s` at most every `progressEveryMs` (default 30 s), checked after each request and each stored batch. Counts only, never keys or upstream text. `bun run sync` now prints the runner's lines as they happen, then the summary.

## Database safety

- **PGlite** has one connection, and it serialises: a transaction holds a mutex that plain queries also wait on, so one Sync's queries never run inside another Sync's transaction. Database work is serialised; the network waits overlap. The server's schedule already runs Sources concurrently on PGlite (ADR-0023).
- **Postgres** (`Bun.sql`) gives each transaction its own pooled connection (10 by default, more than 4 Syncs need).

## Measured

Four Sources (`cisa-kev`, `epss`, `endoflife-date`, `cwe-capec`), real network, fresh PGlite folder: 78.7 s one at a time, 59.8 s with 4. Again on the same folders (mostly unchanged data): 9.8 s and 6.7 s. EPSS's 433,000 rows are database-bound, so they set the floor on PGlite.
