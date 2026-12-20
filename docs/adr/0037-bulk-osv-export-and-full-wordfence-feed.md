# Bulk Syncs as built: OSV from its export bucket, Wordfence's whole feed

Status: Accepted. Builds ADR-0018 (sync everything that changed, match locally). Supersedes the OSV part of ADR-0024 (OSV by package) and the testing-phase filter in ADR-0027 (Wordfence keeps the Catalog's slugs, and `watch-all`).

ADR-0018 lists one bulk feed per Source. Checking each against the code:

| Source            | Before                                                                                   | Now                                |
| ----------------- | ---------------------------------------------------------------------------------------- | ---------------------------------- |
| CVE List          | Already bulk: cvelistV5's hourly and end-of-day delta zips (ADR-0024)                    | Unchanged                          |
| NVD               | Already bulk: `lastModStartDate`/`lastModEndDate` windows of at most 120 days (ADR-0025) | Unchanged                          |
| CISA KEV          | Already bulk: the single JSON file, one conditional request (ADR-0025)                   | Unchanged                          |
| GitHub Advisories | Already bulk: every reviewed advisory by `updated` (ADR-0025)                            | Unchanged                          |
| OSV               | Per package: `querybatch` for each Catalog package                                       | Bulk, per ecosystem (below)        |
| Wordfence         | The whole feed, filtered to the Catalog's slugs and `watch-all`                          | The whole feed, unfiltered (below) |

**No interface change.** ADR-0018 says moving to bulk Syncs needs new adapters only. That holds: the Source interface, the runner, the matcher and the website are unchanged. OSV still reads `identifiers`, but only for the ecosystems they name. No migration was needed.

## OSV: each ecosystem's `modified_id.csv` and `all.zip`

OSV publishes its whole database in a public bucket, `osv-vulnerabilities.storage.googleapis.com`, with one folder per ecosystem: `modified_id.csv` (`<modified>,<id>` for every record, newest first), `all.zip` (every record as `<id>.json`) and `<id>.json` (one record). On 20 December 2026 Packagist's zip was 12 MB (7,651 records), PyPI's 39 MB, npm's 225 MB (234,608 records).

Each Sync, for each ecosystem named in a Catalog package Identifier:

1. Streams `modified_id.csv` from the top and stops reading at the first row older than the ecosystem's cursor, so an hourly Sync downloads a few rows, not npm's 9 MB.
2. A new ecosystem (no cursor) reads `all.zip`: one download rather than thousands of requests.
3. Otherwise it fetches each changed record from `<id>.json`, oldest first, at most 3,000 per Sync across all ecosystems (about 5 minutes at the rate limit, inside the Sync lease). A longer backlog, such as a mass re-export, carries on from the first row not read at the next Sync. The zip is not used for a backlog: for npm, Debian and Ubuntu it is always refused (below), and retrying it every hour would download it every hour.

The cursor is `{ ecosystems: { <name>: <modified time to read from> } }`, kept at the CSV's nanosecond precision, because many records share a millisecond. Rows at or after it are read, so the row at the cursor is read again. After a zip, the cursor is the newest record in the zip itself, so anything changed after the zip was built is in the next CSV. A cursor is never later than the Sync's `now`, so one record dated in the future cannot freeze an ecosystem. There is no 24-hour overlap as in ADR-0024, which covered the API's indexing delay. OSV's own documentation describes this CSV as the way to mirror changes. A cursor from the per-package phase does not parse, so the first bulk Sync reads each ecosystem's zip once.

**Which ecosystems.** Every record in an ecosystem is kept, whichever package it is for, and the matcher links it to Products later (ADR-0005). But only ecosystems the Catalog names are read. All of OSV is hundreds of thousands of records, most of them distribution packages (Debian, Ubuntu, Alpine…) and npm malware reports, which nobody here watches. A Catalog suffix such as `Debian:12` reads the whole `Debian` folder, since the export has one folder per ecosystem. Adding a Product in a new ecosystem brings that ecosystem's full history on the next Sync.

**Skip and record, never stuck** (ADR-0024's rules):

- A CSV row that is not a date and an OSV ID is left out and noted. A line over 300 characters fails that ecosystem as `invalid-response`.
- **A record not served yet** answers 404, or serves an older copy than its row lists (a cache, a late upload). If its row is less than a day old, the cursor stays at that row, so the next Sync asks again. An older copy is never stored over a newer one. Once the row is over a day old, the record is a `skipped-record`, `not-served`, and the cursor moves on. This replaces ADR-0024's `retry` list.
- One that is not JSON, not an OSV record or not the ID asked for is `unreadable`. One the runner would refuse (over 2 MiB, a NUL) is `not-storable`. A zip entry over 8 MiB is `too-large`.
- **A request that fails.** One record whose request fails is handled like a missing one: asked again while its row is recent, after that `fetch-failed`. Three failures in a row, or a rate limit, mean the export is down. The ecosystem stops there, keeps what it read and carries on from the first failed row next Sync. If nothing was answered, the ecosystem has failed.
- A zip over the Source's 128 MiB limit is a `gap` keyed by the ecosystem, `zip-too-large`. So is a broken zip, `zip-unreadable`, and the records before the break are kept. The cursor then moves to the CSV's newest row, so later changes still arrive and the same zip is not downloaded again.
- **One ecosystem cannot hold back the others.** If one fails to download, it keeps its old cursor and is tried next Sync, and the rest go on. The Sync fails only when every ecosystem failed. This follows "rate-limited after progress counts as success" (ADR-0025).

**Known limit: ZIP64.** npm, Debian and Ubuntu have more than 65,535 records, so their zips use ZIP64, which `readZipEntries` refuses. npm also has more entries than the reader's 200,000 limit. A Catalog with an npm package gets a recorded gap for npm's history, then every change after it. Supporting them means ZIP64 in the reader and a zip read from a stream or from disk, not held in memory. That waits until someone watches those ecosystems.

The rate limit stays at 10 requests a second. The bucket publishes none.

## Wordfence: the whole feed

Wordfence already downloaded its whole feed and threw most of it away. Now it keeps every record, except one the runner would refuse (over 2 MiB, a NUL), which is a `skipped-record`, `not-storable`, as in OSV. Now that every record is yielded, one such record would otherwise fail every daily Sync. The Catalog's slugs and `watch-all` no longer decide what is stored. The matcher links each record to the Products whose WordPress slug it names (ADR-0005). The cursor is `{ feed: "full" }`. A cursor from the filtered phase makes the next Sync ask without the stored ETag, so it reads the whole feed once, then keeps the ETag as before.

`watch-all` stays in the Catalog schema, the database and the Source input, but no Source reads it now. Removing it touches Catalog loading, which ADR-0036 is moving into the database. It can go once that lands.

## Consequences

- Storage grows as ADR-0018 expects: all of Wordfence (tens of thousands of records), and every record in each watched OSV ecosystem (Packagist alone is 7,651).
- The first Sync after this change reads each watched OSV ecosystem's zip and Wordfence's whole feed, and the rebuild then merges every new record.

## Security (ADR-0022)

- One host, `osv-vulnerabilities.storage.googleapis.com`, replaces `api.osv.dev`. URLs are built from ecosystem names OSV knows and IDs matching `[A-Za-z0-9][A-Za-z0-9._:-]*`, both percent-encoded. Nothing in a CSV or a zip becomes a URL unless it passes that pattern.
- The CSV is streamed, its lines capped at 300 characters, and the download cancelled once the rows needed are read.
- Zips go through the same reader as the CVE List's (ADR-0024). Their size is capped by the fetch layer at 128 MiB. Every central-directory entry is checked before anything is inflated (at most 200,000 entries, 1 GiB in all, 8 MiB each). Inflation stops past an entry's declared size, which defeats zip bombs, and each CRC-32 is checked. Entries are held in memory and never written to disk, so names cannot traverse paths, and only `<OSV ID>.json` names are read.
- Every record is parsed with zod, its ID must be the one the row or the entry name gave, and it goes through the runner's `checkSourceRecordDraft` before it is yielded.
- Notes name only ecosystems and IDs that passed these checks. They never contain upstream text.
