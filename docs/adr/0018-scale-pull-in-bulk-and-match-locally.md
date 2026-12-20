# Scale phase: Sync everything that changed and match locally, not per Product

Status: Accepted. Its place in the build order is superseded by ADR-0031: built before the public MVP, which comes last. Built as ADR-0037.

Until then, Sources are queried per Product (OSV by package, NVD by CPE), which is the simplest approach for a handful of Products. It does not survive thousands. At NVD's keyless limit, one pass over 3,000 CPEs takes 5 hours, and 30 minutes even with a key. At GitHub's keyless limit of 60 requests per hour, the same pass takes 50 hours.

In the scale phase each Source instead syncs everything that changed since its cursor, whichever Product it affects:

- **CVE List:** the hourly delta downloads from CVEProject/cvelistV5.
- **OSV:** each ecosystem's `modified_id.csv` and zip export.
- **NVD:** `lastModStartDate`/`lastModEndDate` windows of at most 120 days.
- **Wordfence:** the full feed.
- **CISA KEV:** the single JSON file.

The matcher (ADR-0005) then links new Advisories to Products locally by Identifier. The cost of a Sync then depends on how many vulnerabilities changed, not on how many Products are watched.

## Consequences

- The database holds Advisories for Products nobody watches: hundreds of thousands of records. Plan for gigabytes of storage, not megabytes.
- No interface changes: the Source interface (ADR-0013) already takes a cursor and treats the requested Identifiers as optional, so moving to bulk Syncs means new adapters, not changes to the runner, the matcher or the UI.

## Security

Bulk downloads (zips, CSVs) are streamed with size limits, checked against zip bombs and path traversal, and validated record by record. See ADR-0022.
