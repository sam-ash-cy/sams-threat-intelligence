# NVD, GitHub Advisories and CISA KEV adapters: windows, page budgets and a faster limit with a key

Status: Accepted. Refines ADR-0013 and ADR-0023 (the Source interface and runner) for three aggregator Sources from ADR-0006.

Each adapter has its own folder under `packages/core/src/sources/adapters/`, with its recorded-shape fixtures beside it. All three sync in bulk, following ADR-0018: they fetch everything that changed since their cursor, and the matcher decides later which Product each record belongs to. None of them uses the Catalog's Identifiers.

## A faster rate limit when a key is set

ADR-0010 makes the NVD and GitHub keys optional, and each key raises the Source's limit. A Source's rate limit was one fixed value, so a Source could only declare the keyless limit and gain nothing from its key. `Source` now has an optional `rateLimitWithKey`. The runner uses it when it holds the Source's key. Keys are fixed for the life of the process, so each Source's limiter is built once with the right limit. `checkSourceDefinition` refuses a `rateLimitWithKey` on a Source that takes no key.

## NVD

- CVE API 2.0, asked by `lastModStartDate`/`lastModEndDate`. The span from the cursor to now is split into windows of at most 120 days, NVD's limit. Each window is paged with `startIndex`, 1,000 results a page. NVD allows 2,000, but a page of heavy records, such as Linux kernel CVEs with long configuration lists, could pass the runner's 20 MiB response limit.
- The first Sync goes back 365 days (ADR-0008). Later Syncs start one hour before the saved cursor, because NVD can show a change a little after its last-modified time. Records seen twice are stored once.
- **The window can shrink while it is paged.** NVD pages by position. A CVE modified during the Sync gets a last-modified time after the window and leaves it, and every later CVE moves up a place. If the adapter read on from the next index, it would skip one CVE for good. When `totalResults` drops by d, the adapter steps back d places and reads them again. The CVE that left is in the next window or the next Sync.
- The cursor is the end of the last window that finished.
- Without a key the limit is one request every 6 s. NVD asks for that, and it keeps within NVD's 5 requests per 30 s. With `NVD_API_KEY`, sent in the `apiKey` header, the limit is 50 requests per 30 s.
- NVD answers 403 when its limit is passed. The adapter treats that as a rate limit. If at least one window finished, the Sync ends there and saves that cursor. Otherwise it fails, and the next scheduled Sync tries again.
- A window is cut off after 1,000 pages, and an empty page before the promised total fails the Sync. Either way, a broken answer cannot make the adapter ask forever.

## GitHub Advisories

- `GET /advisories?type=reviewed&sort=updated&direction=asc&per_page=100&updated=>=<cursor>`, following the `after` cursor in the Link header. Only the cursor value is taken from the header, after checking that it looks like one. The next URL is rebuilt from our own parameters, so the header cannot point a request anywhere else.
- **Only reviewed advisories.** Unreviewed advisories are copies of NVD records without package data, and NVD and the CVE List already cover them. Malware is not a vulnerability. Both would also spend the keyless budget of 60 requests an hour.
- The first Sync goes back 365 days. When a Sync reads the whole list, the cursor is the newest `updated_at` seen. The next Sync asks from that second again (`>=`), so it may fetch a few advisories twice, but it never skips one.
- When a Sync stops part way, at its page budget or a rate limit, the cursor keeps the same `updatedSince` plus the `after` paging cursor of the next page. The next Sync asks the same list from that page. GitHub's cursors are positions in the sorted list, so this neither re-reads nor skips anything, even if thousands of advisories share one `updated_at` second. If GitHub stops accepting a saved paging cursor (400 or 422 on the first request), the adapter reads the list from its start.
- The paging cursor is read from the raw query string of the `rel="next"` link and percent-decoded, because `URLSearchParams` would turn a base64 `+` into a space.
- **Page budget.** Without a token the limiter allows 50 requests an hour, and a Sync fetches at most 40 pages. The Source syncs at most hourly (`syncIntervalMinutes: 60`), so a keyless Sync never waits inside the limiter, which would outlast its lease. A long backlog is worked through over several hourly Syncs, each carrying on from the page where the last one stopped. With `GITHUB_TOKEN`, sent as `Authorization: Bearer`, the limit is 4,500 an hour and the budget is 1,000 pages.
- GitHub signals its limit with 403 or 429, plus `x-ratelimit-remaining: 0` or `Retry-After`. The fetch layer already handles 429. The adapter reads a 403 with those headers as a rate limit, and any other 403 as a plain HTTP error. As with NVD, being rate-limited after at least one page ends the Sync with the progress made so far.
- Requests send `Accept: application/vnd.github+json` and `X-GitHub-Api-Version: 2026-03-10`.

## CISA KEV

- One conditional GET of the catalog JSON from `www.cisa.gov`. A 304 changes nothing. A changed catalog is yielded whole, one draft per CVE, and storing skips unchanged payloads.
- `modifiedAt` is null: KEV records have no modified date, and `dateAdded` stays in the payload. The cursor records the catalog version and release date for the Admin to see. The ETag does the real work.
- These records are what will make an Advisory Exploited (CONTEXT.md). Setting that flag belongs to merging and matching (ADR-0005, ADR-0007), not to this adapter.
- **Removals: only the latest catalog counts.** CISA has occasionally removed a CVE added in error. After the CVE records, each changed catalog yields one more record, `kev-catalog-cve-list` (`CISA_KEV_CATALOG_LIST_ID`), which lists every CVE in that catalog. A CVE counts as Exploited only while that list holds it. `isInLatestKevCatalog(cveId, catalogList)` checks this, and merging and matching (ADR-0026) must use it and must not treat the list record as a CVE. Nothing is deleted, and the Source interface stays the same.
  - The list is one row, yielded last. A Sync that stops part way therefore leaves the previous list whole, and nothing depends on when the runner saves the cursor.
  - The list itself changes when a CVE is removed, so a removal counts even when CISA keeps the same `catalogVersion` for a second release in one day.
  - A catalog that is empty, or whose `vulnerabilities` do not match its own `count`, fails the Sync. A broken or cut-short download can never clear the list.
  - The other option was a tombstone, where bulk Sources mark records they did not yield as removed. It was rejected because it changes the shared interface for one Source.

## Decisions confirmed by the user (2026-12-19)

- KEV removals: only the latest catalog counts (above).
- GitHub Advisories: reviewed advisories only.
- GitHub without a token: keep the cautious limits, 50 requests an hour and 40 pages per hourly Sync.
- A Sync that is rate-limited after making progress ends as a success, with the progress saved. It fails only if it made no progress.

## Attribution (ADR-0014)

- **NVD:** "This product uses the NVD API but is not endorsed or certified by the NVD." This is the notice its terms require.
- **GitHub Advisory Database:** CC BY 4.0, with its licence page linked.
- **CISA KEV:** CC0 1.0. Its licence asks that use not be presented as an endorsement by CISA or DHS, so the attribution carries that as a notice.

## Testing

`syncSourceWithFakes` in `@sti/testing` runs one adapter through the real fetch layer, with a fake network, fake DNS and a fake clock. Tests check the real rate limiter's timing, such as 6 s between NVD requests without a key and none with one. They also check how retries and Retry-After are handled, and the ETag round trip. The fixtures follow each API's real response shape, with made-up records. That includes NVD's empty answer, which leaves out the `vulnerabilities` list altogether.

## Security

- Each adapter lists its one host (`services.nvd.nist.gov`, `api.github.com`, `www.cisa.gov`). Keys reach only that host, in a header added by the fetch layer (ADR-0023). Tests check that a key is never in a URL.
- Every response is parsed with zod before use, and the fields the adapter relies on are checked: CVE and GHSA ID formats, and timestamps. A response of the wrong shape fails the Sync. The error names the host and path, never the body, zod's issues or the query string.
- Paging cannot be steered by upstream data: GitHub's next link gives only a checked cursor, and NVD's paging is capped.
