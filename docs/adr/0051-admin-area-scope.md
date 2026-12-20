# The Admin area: one Admin, every editor, a review queue and an audit log

Status: Accepted. Refines ADR-0015 and ADR-0016's `/admin` page for the wider Catalog (ADR-0039 to ADR-0047). The login and its protections are ADR-0022's.

## Context

ADR-0015 gives one Admin a login, a Catalog editor, Suggestions and Source health. The wider platform adds Categories with kinds and filters, feeds with terms, uncertain Matches, Source terms reviews and, later, labels such as zero-day. The brief also asks for roles and user management.

## Decision

- **Still one Admin,** with the login of ADR-0015 and ADR-0022. No roles or staff accounts; revisit only if a second curator exists.
- **Pages under `/admin`, writing through `/api/admin/*`** (session cookie, CSRF token, rate-limited):
  - **Catalog:** Products, Identifiers and Categories. Saving runs the same validation as `catalog:load` (ADR-0036), including the tree's depth and cycle checks (ADR-0039), and an Identifier change re-matches as before (ADR-0035).
  - **Categories:** kind, parents and order, filter with a live preview count (ADR-0041), feeds and directory links.
  - **Sources:** health, last success and failure, failing since when, `terms` and review status (ADR-0043), and a button to start a Sync.
  - **Review queue:** possible Matches to confirm or reject, merge conflicts (`merge_conflicts`, ADR-0026), skipped records (`source_skips`, ADR-0024), Suggestions, zero-day labels (ADR-0047), and later AI suggestions (ADR-0053).
- **A confirmed or rejected possible Match is kept** in `match_decisions (advisory_display_id, product_slug, decision)` and survives rebuilds; the matcher reads it. It is keyed by the Advisory's display ID and the Product's slug, not row IDs, because a rebuild can delete an Advisory row and recreate it with a new ID (ADR-0026, merge conflicts).
- **Source health keeps when it started failing:** `sync_cursors` gains `failing_since`, so pages can say "failing since 14:02" (ADR-0016, ADR-0034).
- **Every Admin write is logged** in `admin_audit (at, action, target, before, after)`. No personal data is stored.

## Considered options

- **Roles and user management now.** Rejected: one person curates; roles would add sign-up and permission code with nobody to use it.
- **Keep editing only by importing files.** Rejected once the Admin login exists: small fixes should not need a file round trip. Import and export stay for bulk work.

## Consequences

The Admin area is built after the scale phase and before the public launch (ADR-0031). Each editor gets DB tests for its validation and its audit entry.

## Security

The admin API is never cached, rejects requests without the session and CSRF token, and validates every body with the same zod schemas as the import (ADR-0022).
