# A Catalog load marks records pending; the KEV list is marked merged with its batch

Status: Accepted. Refines ADR-0028 (when records are pending, and how the KEV catalog list is marked merged). Nothing in ADR-0026's merge and match rules changes.

## Decision

- **A Catalog load that adds or removes an Identifier marks every Source Record pending**, as the last step of its transaction. The load takes the rebuild lock first, before any row lock, so it never interleaves with a rebuild batch. Matches come from Identifiers only (ADR-0005), so a Product renamed with the same Identifiers marks nothing. The next rebuild, even a changed-only one, merges and matches every Advisory again from the stored records: nothing is downloaded again. `bun run rebuild-advisories` after `catalog:load` is no longer needed.
- **After any Sync, the rebuilder also rebuilds when records of a Source with a reader are pending in the database**, not only when that Sync stored something. So a Catalog loaded into a running server's database is matched after its next Sync (still at most once per 5 minutes). `bun run sync` does the same.
- **The KEV catalog list is marked merged with the rest of its batch, and only if its `content_hash` is still the one read**, like every other record (ADR-0028). Its CVEs and hash are read in one query. Before, its flag was cleared without that check, so a list a Sync stored while the old one was being merged was marked merged unread, and Exploited dates went missing until the next KEV change.

## Consequences

- A Catalog load that changes Identifiers costs one full rebuild, in batches, at the next Sync, the same as a server restart.
- Each Sync that stored nothing costs one indexed query for pending records.
- Marking every record pending can still deadlock with a Sync storing records at that moment. Postgres then aborts one of them whole: the Sync is retried at its next run, or `catalog:load` fails with nothing changed and is run again.
