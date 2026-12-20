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
2. Fetches each changed record from `<id>.json`. With no cursor (a new ecosystem) or more than 1,000 changes (a long outage, a mass re-export), it reads `all.zip` instead: one download rather than thousands of requests.

The cursor is `{ ecosystems: { <name>: <newest modified read> } }`. After a zip, that is the newest record in the zip itself, so anything changed after the zip was built is in the next CSV. The row at the cursor's millisecond is read again, because the CSV's times carry nanoseconds. There is no 24-hour overlap as in ADR-0024: that covered the API's indexing delay. The CSV is built with the files, and this is how OSV's own documentation says to mirror it. A cursor from the per-package phase does not parse, so the first bulk Sync reads each ecosystem's zip once.

**Which ecosystems.** Every record in an ecosystem is kept, whichever package it is for, and the matcher links it to Products later (ADR-0005). But only ecosystems the Catalog names are read. All of OSV is hundreds of thousands of records, most of them distribution packages (Debian, Ubuntu, Alpine…) and npm malware reports, which nobody here watches. A Catalog suffix such as `Debian:12` reads the whole `Debian` folder, since the export has one folder per ecosystem. Adding a Product in a new ecosystem brings that ecosystem's full history on the next Sync.

**Skip and record, never stuck** (ADR-0024's rules):

- A CSV row that is not a date and an OSV ID is left out and noted. A line over 300 characters fails that ecosystem as `invalid-response`.
- A record that answers 404 is a `skipped-record`, `not-served`. One that is not JSON, not an OSV record or not the ID asked for is `unreadable`. One the runner would refuse (over 2 MiB, a NUL) is `not-storable`. A zip entry over 8 MiB is `too-large`. ADR-0024's `retry` list is gone: a record changed again is in the CSV again.
- A zip over the Source's 128 MiB limit is a `gap` keyed by the ecosystem, `zip-too-large`. So is a broken zip, `zip-unreadable`, and the records before the break are kept. The cursor then moves to the CSV's newest row, so later changes still arrive and the same zip is not downloaded every hour.
- **One ecosystem cannot hold back the others.** If one fails to download, it keeps its old cursor and is tried next Sync, and the rest go on. The Sync fails only when every ecosystem failed. This follows "rate-limited after progress counts as success" (ADR-0025).

**Known limit: ZIP64.** npm, Debian and Ubuntu have more than 65,535 records, so their zips use ZIP64, which `readZipEntries` refuses. npm also has more entries than the reader's 200,000 limit. A Catalog with an npm package gets a recorded gap for npm's history and every change from then on. Supporting them means ZIP64 in the reader and a zip read from a stream or from disk, not held in memory. That waits until someone watches those ecosystems.

The rate limit stays at 10 requests a second. The bucket publishes none.

## Wordfence: the whole feed

Wordfence already downloaded its whole feed and threw most of it away. Now it keeps every record, so the Catalog's slugs and `watch-all` no longer decide what is stored. The matcher links each record to the Products whose WordPress slug it names (ADR-0005). The cursor is `{ feed: "full" }`. A cursor from the filtered phase makes the next Sync ask without the stored ETag, so it reads the whole feed once, then keeps the ETag as before.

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
