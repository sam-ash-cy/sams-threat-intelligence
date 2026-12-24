# Sources are fetched on a schedule, never when a page loads

Status: Accepted. Partly superseded by ADR-0023: timers are plain per-Source `setTimeout`s, not `croner`. ADR-0063 lets the Admin, and only the Admin, start a Sync from `/admin`.

A worker inside `apps/server` runs a Sync for each Source on its own timer; the API only reads the database. Outside Sources are slow (1 to 7 seconds per request when tested) and rate-limited (NVD: 5 requests per 30 seconds without a key; GitHub: 60 per hour). Fetching on page load would make pages slow and use up the limits, and on a public site every visitor would multiply the calls.

Each Source keeps a cursor recording how far its last successful Sync got, and asks only for what changed since. Where the server supports it (CISA KEV, Wordfence and wordpress.org do), requests are conditional on ETag or Last-Modified, so an unchanged Source costs one tiny request. A shared runner enforces each Source's rate limit, so adapters don't each re-implement throttling (ADR-0013).

## History and ordering

- **First Sync of a new Product:** keep whatever history a per-Product query returns (OSV returned Laravel's whole history in one 586 KB response). Date-windowed Sources (NVD, the CVE List) go back 365 days.
- **"Newest" means published date, never modified date.** NVD modified a 2004 CVE in 2026. Sorting by modified date would show it as new. An Advisory that changes later gets an "Updated" marker instead of jumping to the top.
- Each Advisory also stores when we first saw it, for Advisories with no published date.

## Consequences

- Data is as fresh as the schedule, minutes to hours, not real time. The Admin can start a Sync by hand (ADR-0015).
- Timers run in-process, one per Source (ADR-0023; `croner` was the first plan). Move to a job queue only when the server runs as several instances. Until then a lease row in `sync_cursors` stops two processes syncing one Source at once.

## Security

The shared runner enforces a timeout and a maximum response size on every request, so a slow or hostile Source cannot stall or exhaust the worker. Because pages never trigger fetches, Visitors cannot use the site to flood a Source. See ADR-0022.

As built (ADR-0023): 30 s per request, redirects and body included, 20 MiB per response, and a `Retry-After` longer than 2 minutes fails the Sync rather than holding the worker. `/api/sources` shows each Source's health with an error summary written by the runner, never upstream text.
