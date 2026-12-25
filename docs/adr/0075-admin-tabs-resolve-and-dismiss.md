# Nine Admin tabs, and resolve or dismiss for merge conflicts and skips

Status: Accepted. Changes ADR-0069's six Admin pages into nine; the rest of ADR-0069 stays. Keeps ADR-0015's sign-in and ADR-0022's CSRF, cookie, lockout, body limits and audit unchanged.

## Context

The redesign (ADR-0074) gives the Admin one tab per queue. Merge conflicts and what Syncs skipped were read-only: once the Admin had looked at one there was no way to clear it, so the counts on Needs attention never went down. Suggestions could be rejected in bulk by the API, but the page had no way to do it.

## Decision

- **Nine pages under one hero and tab row:** Needs attention (`/admin`), Suggestions (`/admin/suggestions`), Catalogue (`/admin/catalog`), Possible matches (`/admin/matches`, with your decisions), Merge conflicts (`/admin/conflicts`), Zero-day labels (`/admin/labels`), Threat relations (`/admin/threats`: mentions and assessed relations), Data sources (`/admin/sources`: health, Sync now, terms, and what Syncs skipped) and Audit log (`/admin/audit`). `/admin/review` redirects to `/admin/matches`.
- **Accepting a Suggestion opens the Catalogue tab** with the draft filled in, carried in the router's history state, not the URL.
- **Resolve a merge conflict:** the row is deleted and its records are marked to merge again, under the rebuild lock. The next rebuild stores it again if the Sources still disagree.
- **Dismiss a merge conflict:** it is hidden (`merge_conflicts.dismissed_at`) until its CVE IDs, aliases or records change; a changed conflict shows again.
- **Resolve a skip:** the row is deleted. A Sync that skips it again records it anew.
- **Dismiss a skip:** it is hidden (`source_skips.dismissed_at`) until a Sync skips it for another reason.
- **Bulk reject Suggestions:** check boxes and "Reject selected" call the existing `POST /api/admin/review/suggestions/reject`.
- Every new action is a POST behind the Admin session and CSRF token, validated with zod, asks first in the browser, and writes one audit row.

## Considered options

- **Delete a dismissed row instead of marking it.** Rejected: the next rebuild or Sync would bring it straight back, so dismiss would mean nothing.
- **Resolve a conflict by merging the records by force.** Rejected: the rebuild refuses on purpose (ADR-0007); the Admin fixes the cause at the Source or in the catalog, then asks for a fresh merge.

## Consequences

Migration `0028_admin_dismissals` adds the two nullable columns. Dismissed rows are left out of the lists, so the counts on Needs attention and in the hero drop.
