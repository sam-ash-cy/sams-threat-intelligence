# Rebuild Advisories in batches, from the records that changed

Status: Accepted. Refines ADR-0026 (how the rebuild reads and writes; the merge and match rules are unchanged).

ADR-0026 rebuilt every Advisory from every stored record after each Sync. NVD, the CVE List and GitHub store every vulnerability whatever the Catalog watches, so that grows to hundreds of thousands of records: a benchmark merged 200,000 drafts in 2.8 s using 540 MB, on every Sync, inside the web server.

## Decision

- Each Source Record has `merge_pending` (set whenever the Sync stores or changes it) and `aliases` (its canonical Aliases when last merged, GIN-indexed).
- A rebuild works in **batches**: up to 500 pending records, then every record that shares an Alias with them (new or old Aliases) or is linked to the same Advisory, repeated until nothing new joins. That closed set is everything the merge needs to rebuild those Advisories, so merging it alone gives the same result as merging everything.
- Each batch runs in its own transaction under the rebuild lock and writes only within its scope: the Advisories linked to its records or holding one of their Aliases, their Matches, and the conflicts naming one of its records.
- A record is marked merged only if its `content_hash` is still the one that was read, so a record a Sync changes mid-rebuild is merged again.
- A new KEV catalog list pulls in the CVEs in it and the Advisories that were Exploited, so the flag follows the list without any CVE record changing.
- After the batches, Advisories no record of a Source with a reader is linked to any more, and conflicts with no records left, are removed.
- After a Sync only pending records are merged (`onlyChanged`). The CLI, `rebuild()` and the server's first rebuild after start mark every record pending first, so Catalog and reader changes are picked up. Rebuilds after a Sync are spaced at least 5 minutes apart.

## Consequences

- Memory is bounded by a batch, not by the database, and a Sync that changed ten records costs about ten records (plus their relatives).
- A full rebuild still reads everything, but in batches; it is run at start and by hand.
- An Alias shared by a very large group (say a vendor ID many records name) makes that group one batch. That is the same as before for that group.
- An unreadable record is marked merged with its old Aliases; it is tried again when it changes or at the next full rebuild.
