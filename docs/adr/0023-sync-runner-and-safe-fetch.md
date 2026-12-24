# The Sync runner: a guarded fetch, a lease per Source, and plain timers

Status: Accepted. Refines ADR-0013 (the Source interface) and ADR-0008 (the schedule). Replaces ADR-0008's choice of `croner` with plain timers. `runSources` running Sources one after another is superseded by ADR-0064.

ADR-0013 says the shared runner owns throttling, retries, conditional requests, limits and cursor saving. Building it (Wave 2) needed these decisions.

## The Source interface, as built

The interface in `packages/core/src/sources/source.ts` follows ADR-0013, with these additions:

- **The cursor is the generator's return value.** `sync()` yields `SourceRecordDraft`s and `return`s the new cursor, or `undefined` to keep the old one. The runner reads it only after the last record, so a Sync that throws can never save a cursor.
- **`allowedHosts`:** the only hosts the Source may fetch, redirects included. A feed Source lists its feed's host.
- **`attribution`:** name, homepage, terms URL, and an optional required notice and licence (ADR-0014). It is written in code, never taken from Source data.
- **`keyPlacement`:** the header that carries the key. The adapter never sees the key: the fetch layer adds it, and drops the header if a redirect changes host. `hasKey` tells an optional-key Source whether to use the faster limits.
- **`syncIntervalMinutes`:** optional, per Source. Otherwise the default is `SYNC_INTERVAL_MINUTES`.
- **Conditional requests cover one URL per Source.** `sync_cursors` stores one ETag/Last-Modified pair. A Source asks for it with `conditional: true` on its single bulk request (CISA KEV, a feed). That is enough for every Source in ADR-0006, and paged APIs use their cursor instead.

## The fetch layer

All of it except DNS is in `@sti/core`, runtime-neutral, with `fetch`, DNS and the clock passed in:

- **`fetchWithSsrfGuard`** checks every hop, the first request and each redirect. A hop must pass `checkPublicHttpsUrl` and the Source's host allow-list. Every address its host resolves to must also pass `isPublicIpAddress`, which refuses private, loopback, link-local, CGNAT, documentation, multicast, IPv4-mapped/NAT64/6to4 forms of those, unique-local IPv6 and cloud metadata addresses. Redirects are followed by hand, up to 3. One timeout (30 s) covers DNS, every hop and the body. The body is streamed and cut off at 20 MiB. Callers cannot set `Host` or `User-Agent`.
- **`createConditionalFetch`** wraps the guard with:
  - the Source's rate limit, a sliding window shared by every Sync of that Source in the process;
  - retries with exponential backoff for timeouts, network and DNS faults, and 502/503/504;
  - 429/503 waits as long as `Retry-After` asks, and holds every request to that Source until then. A `Retry-After` over 2 minutes fails the Sync instead of stalling the worker; the next scheduled Sync tries again;
  - ETag/Last-Modified;
  - the key header.
- **The User-Agent is generic:** `sti-sync/0.1 (vulnerability dashboard; automated)`. It never carries a person's name, email or repository handle. If a Source ever needs contact details, use a project address added for that purpose.
- **DNS** (`node:dns` `lookup`, all addresses) is the one Bun/Node-specific piece. It lives in `@sti/sync`.

**Known limit: DNS rebinding.** `fetch` resolves the host again when it connects, so a host whose DNS changes between our check and the connection could still reach a private address. Bun's `fetch` cannot be pinned to a checked IP. The host allow-list closes the gap: only hosts we chose, run by the Source's own operator, are ever fetched, and Visitor input never becomes a URL (ADR-0022). If user-supplied feed URLs ever arrive (ADR-0015 Suggestions), they still go through the Admin and the allow-list, and pinning (a custom connector, or an egress proxy) should be revisited then.

## The runner and overlapping runs

`createSyncRunner` (in `@sti/sync`) runs one Source as follows:

1. Register it.
2. If it requires a key that is not set, mark it `needs-key` and stop.
3. Take its lease.
4. Read its cursor and validators.
5. Run the adapter, checking each draft (`checkSourceRecordDraft`) and storing them idempotently in batches.
6. On success, save the cursor, validators and `working` in one statement that also releases the lease. On failure, record `failing` and a short summary (`summarizeSyncError`), and leave the cursor alone.

Records fetched before a failure are kept. Storing is an upsert by (Source, external ID) that skips unchanged payloads, so fetching them again next time costs nothing. `runSources` runs Sources one after another and catches everything per Source, so one failure never stops the others.

**The lease is a row update, not a database lock.** `sync_cursors.locked_until` and `lock_token` are set with `UPDATE … WHERE locked_until IS NULL OR locked_until <= now`. One run wins; the other reports `already-running`. The lease is renewed around every request (at most every third of its length) and after every batch, so a slow, rate-limited Sync that stores few records keeps it. It expires after 15 minutes, so a crashed run never blocks a Source for good. Saving success requires the token, so a run that lost its lease saves nothing.

**Running beside the server needs Postgres.** A PGlite folder is one process's private database. Two processes opening it can corrupt it. So `openDb` adds a lock file named after its PID to the folder and refuses to open if another live process has one (`claimPgliteDataDir`). Each process only creates and deletes its own lock file, or ones left by dead processes, so no lock is checked and then replaced in between. With PGlite, run `bun run sync` while the server is stopped; with Postgres, run it any time.

Considered options:

- **Postgres advisory locks:** session locks need one dedicated connection, which `Bun.sql`'s pool does not promise. Transaction locks would hold a transaction open for the whole fetch. On PGlite, with one connection, that would block every API query until the Sync ended.
- **An in-process flag only:** misses `bun run sync` running beside the server, and a second server instance.

## The schedule

`startSyncSchedule` gives each Source its own `setTimeout`. The next run is timed from the end of the last, so a slow Source never stacks up runs. Intervals run from 1 minute to 1 week, because `setTimeout` fires at once for delays over about 24.8 days. On shutdown `stop()` aborts a signal, so a running Sync stops at its next request or record, records itself as failed and frees its lease. `stop()` waits for that for at most 5 s, inside Docker's 10 s grace. A Sync stuck in a Retry-After wait is abandoned, and its lease expires. `apps/server` starts it through `startServerSyncSchedule` after it begins listening, and stops it on shutdown. `SYNC_INTERVAL_MINUTES` (default 60) sets the default interval, and `0` turns the schedule off. `bun run sync [sourceId]` runs a Sync by hand.

`croner` (ADR-0008) is not used. Fixed intervals per Source need no cron expressions, and one dependency fewer is a smaller supply chain (ADR-0019, ADR-0022). Add it if a Source ever needs a wall-clock schedule ("at 02:00").

## JSONB on both drivers

Drizzle's `jsonb` column sends `JSON.stringify(value)`. PGlite passes that text through, but `Bun.sql` encodes the parameter by the column's type, so the text was encoded a second time. Every value on a Postgres server, including Wave 1's `identifiers.data`, was stored as a JSONB string. Drizzle decoded it on reading, so it went unnoticed, but SQL on the value (`payload->>'id'`) saw nothing. `packages/db/src/jsonb-column.ts` casts the parameter to `text` first, which both drivers send as plain JSON text. Migration 0002 repairs rows written the old way. A Postgres-server test checks `jsonb_typeof`.

## Health

`sync_cursors.status` is the Source's Coverage status: `working`, `failing`, `needs-key`, or null before its first Sync. `/api/sources` shows each Source's status, last attempt, last success, last error summary and whether a Sync is running.

## Security

- SSRF: static URL check, host allow-list and DNS check on every hop; redirects re-checked; the DNS rebinding limit above is accepted because of the allow-list.
- Limits on every request: timeout, response size, redirect count, and a per-record payload size (2 MiB) and external-ID length. Payloads with a NUL or a lone surrogate (which Postgres refuses) fail the Sync with a clear message.
- Keys: only in `Secret` until the fetch layer sets the header. The header is dropped on cross-host redirects, the value is never in an error, and it is redacted from stored errors as a second line of defence.
- Stored and shown errors are summaries this project wrote: host and path, never query strings, headers, bodies or upstream messages. Anything unexpected is stored by error name only. Draft errors never quote the draft, not even its external ID. `/api/sources` is public, so it shows only that summary.
- The User-Agent names no person.
- Tests use the network guard, fake DNS and recorded fixtures only (ADR-0021).
