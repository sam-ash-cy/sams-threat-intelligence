# Admins can start a Sync from /admin

Status: Accepted by the owner (one Source per press; no "Sync everything" button). Supersedes, for the Admin only, ADR-0008's rule that pages never trigger a fetch. Refines ADR-0051's "button to start a Sync" on the Sources page. To be built in Wave F2; nothing is built yet.

## Context

`bun run sync` needs a terminal and, with PGlite, a stopped server (ADR-0023). Once the Admin area exists, the Admin should be able to refresh one Source from the browser, for example after fixing a key or a failing feed, without waiting for its timer.

## Decision

- **A "Sync now" button per Source** on the `/admin` Sources page (ADR-0051, Wave F2). Admin only, behind the login, session cookie and CSRF token of ADR-0022.
- **It writes through `POST /api/admin/sources/:id/sync`.** The handler starts `runner.runSource` on the server's own Sync runner and answers at once with "started" or "already running". It never waits for the Sync, so a slow Source never holds the request.
- **The same runner and lease.** The Sync takes the Source's lease like a scheduled one, so a button press during a scheduled Sync, or a second press, reports `already-running` and fetches nothing. The Source's own rate limiter applies, because it is shared by every Sync of that Source in the process.
- **Rate-limited:** at most one start per Source per minute, and a small cap per Admin session, on top of the `/api/admin/*` limit.
- **Audit-logged** in `admin_audit` (ADR-0051): action `source.sync`, target the Source ID, the outcome once known. No personal data, no keys, no upstream text.
- **Advisories are rebuilt** as after a scheduled Sync, through the server's rebuilder and its minimum gap (ADR-0026).
- **Never on public pages.** No public route, button or query parameter starts a fetch; Visitors still cannot use the site to flood a Source. ADR-0008 stands for everyone but the Admin.

## Considered options

- **Keep `bun run sync` only.** Rejected: it needs shell access, and with PGlite the server must be stopped.
- **A button that waits and shows the result.** Rejected: a Sync can take minutes (EPSS); the Sources page shows the result through the existing health fields instead.
- **A "Sync everything" button.** Left out for now: the schedule already does it, and one Source at a time keeps the load predictable.
