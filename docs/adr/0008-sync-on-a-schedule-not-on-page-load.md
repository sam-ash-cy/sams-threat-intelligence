# Sources are fetched on a schedule, never when a page loads

A worker inside `apps/server` runs a Sync for each Source on its own timer; the API only reads the database. Outside Sources are slow (1 to 7 seconds per request when tested) and rate-limited (NVD: 5 requests per 30 seconds without a key; GitHub: 60 per hour), so fetching on page load would make pages slow and use up the limits, and once hosted every visitor would multiply the calls.

Each Source keeps a cursor, the time of its last successful Sync, and asks only for what changed since. Where the server supports it (CISA KEV, Wordfence and wordpress.org do), requests are conditional on ETag or Last-Modified, so an unchanged Source costs one tiny request.

## Consequences

- Data is as fresh as the schedule, minutes to hours, not real time. A "sync now" button starts a Sync and the page updates when it finishes.
- Timers run in-process with `croner`. Move to a job queue only when the server runs as several instances.
