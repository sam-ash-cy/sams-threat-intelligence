# Feed Sources and Wordfence: one Source per feed, safe XML, a large keyed download

Status: Accepted. Its Wordfence testing-phase filter (Catalog slugs and `watch-all`) is superseded by ADR-0037: Wordfence keeps its whole feed. Refines ADR-0012 (Bulletins), ADR-0006 (the feed and keyed Routes), ADR-0023 (the Source interface: adds `maxResponseBytes`, `timeoutMs` and the `watchAll` sync input; the fetch layer adds `skipStoredValidators` and `stream`) and ADR-0004 (a Category may be marked `watch-all`).

Wave 3 built the first feed and keyed adapters. These are the decisions that building them needed.

## One Source per Catalog feed

ADR-0006 says one generic adapter covers every feed. It does, but it runs as **one Source per feed**: `createProductFeedSource({ productSlug, url })`, with the ID `feed:<host><path>` (for example `feed:www.php.net/releases/feed.php`). A URL with a query string has its odd characters replaced by `-` and a short hash added, so two feeds never share an ID. Two spellings of one URL (`WWW.php.net:443` and `www.php.net`) give the same ID; the second is left out and logged.

Why not one "all feeds" Source:

- **Health.** One broken feed would mark every feed as failing. Per feed, the Admin sees which one broke.
- **ETag.** The runner stores one ETag / Last-Modified pair per Source (ADR-0023), so each feed gets its own 304.
- **SSRF.** Each Source's host allow-list is exactly its feed's host. A feed may redirect within its own host only, and every hop is still DNS-checked for private addresses.

Feed Sources are read from the Catalog (`product_feeds`) when the server starts and when `bun run sync` runs (`readSourcesToRun`), so a feed added to the Catalog is picked up on the next start. `bun run sync 'feed:*'` runs every feed.

## Feed items are stored twice: raw, then as Bulletins

Each item is a Source Record whose payload is the Bulletin in plain text (`FeedBulletinPayload`: Product slug, feed URL, title, link, summary, date, and the CVE/GHSA/PKSA IDs found in its text). After storing a feed Source's records, the runner rebuilds that Source's rows in `bulletins` from them (`storeBulletinsFromFeedRecords`), upserted by (Source, external ID). The raw records stay the truth (ADR-0007), so Bulletins can be rebuilt at any time. Linking a Bulletin to the Advisories its IDs name is left to merging and matching.

The payload is already plain text, not the feed's HTML: ADR-0012 says HTML is stripped before storing. It is checked against its zod schema before it is yielded, so a stored record can never break the rebuild (dates outside years 1 to 9999 are dropped for that reason).

## Safe XML

`fast-xml-parser` (ADR-0022), pinned exactly, MIT, with entity processing off. On top of that:

- **A document with a DOCTYPE or an entity declaration is refused** before parsing, outside CDATA and comments. Feeds never need one, and refusing it rules out external entities (XXE) and entity expansion ("billion laughs") whatever the parser does.
- The parser validates well-formedness first, and nesting is capped at 64 levels.
- Feed responses are capped at 5 MiB, items at 200 (the newest), titles at 300 characters and summaries at 2,000.
- Title and summary elements are kept as raw text and reduced to plain text by our own scanner (`htmlToPlainText`): script, style and iframe content dropped, tags removed, entities decoded, and any tag that decoding produces removed too. Links are kept only if they are http(s) without credentials, resolved against the feed's final URL.

`fast-xml-parser` 5 pulls in six small packages by the same maintainer (all MIT, none with install scripts). That is the supply-chain cost of following ADR-0022 rather than writing an XML parser.

## Wordfence Intelligence v3

- `GET https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production`, with `Authorization: Bearer <WORDFENCE_API_KEY>` added by the fetch layer. Without a key the runner marks it `needs-key` and sends nothing (ADR-0010). A 401 or 403 fails it with "Wordfence refused the API key", never quoting the response.
- **The feed is one JSON object of every vulnerability, over 100 MB.** It has no filter or paging that we know of. So the Source declares `maxResponseBytes` of 256 MiB and `timeoutMs` of 10 minutes (new optional fields on `Source`; at most 512 MiB and 10 minutes, inside the 15-minute lease, checked by `checkSourceDefinition`), syncs once a day, asks with ETag / Last-Modified, and **reads the body as a stream** (below).
- **Testing phase filter.** It keeps only records for WordPress plugin and theme slugs in the Catalog, plus WordPress core when the Catalog has its CPE, plus every plugin or theme when a Category is marked `watch-all` (below). This filters what is stored, as a per-Product query would; it does not decide which Product a record belongs to (ADR-0013). The cursor holds a hash of the filter (slugs, core, and the `watch-all` kinds), and when the Catalog changes (or on the first Sync) it asks with `skipStoredValidators`: the stored ETag is not sent, so a new plugin gets its history at once, but the new ETag is kept, so the next unchanged day is a 304.
- A record without the expected shape is skipped, so one odd entry never blocks every WordPress Product; the Sync fails only if no record has the expected shape. The scale phase (ADR-0018) can drop the filter.
- Each stored record is the raw item, including its `copyrights` notices, which ADR-0014's attribution will need.

### Reading the feed as a stream

Holding a 100+ MB feed, and the objects `JSON.parse` builds from it, would take a few hundred MB once a day. So the feed is read one record at a time and memory stays flat whatever its size:

- **The fetch layer streams.** A request with `stream: true` gets a 2xx body from `bodyChunks()` instead of `text()` / `json()`. It is still the guarded fetch (`fetchWithSsrfGuard` with `streamBody`): every redirect hop is checked before the body is handed over, a declared Content-Length over the limit is refused before reading, the bytes are counted as they arrive and the read stops as soon as they pass `maxResponseBytes`, and the timeout becomes a budget of network time: what is left of it when the headers arrive is spent only while waiting for the next chunk, not while the runner stores the records already read (with `watch-all`, tens of thousands of them). A trickling server still runs out of it. If the runner is stopped or loses its lease as the headers arrive, it cancels the body at once. Content-Encoding is undone by the runtime's `fetch` before the guard sees the bytes, exactly as for a buffered body, so the limit counts decoded bytes. Other statuses (304, 401, 429) are still buffered: they are small. A body that is not wanted is cancelled. A failure while reading is not retried; the next daily Sync tries again.
- **Our own reader, no new dependency.** `readJsonObjectEntries` reads exactly the feed's shape, one top-level object of ID to record. It tracks strings and bracket depth to find where each record ends, then gives that slice to `JSON.parse`, so only one record's text is held at a time (at most 4 M characters). It is about 200 lines with tests for records split at every byte, multi-byte characters split across chunks, malformed records mid-stream, truncation and the size limits. A general streaming JSON package would be more code to trust for one known shape (ADR-0022).
- **What fails and what is skipped.** A record that is not valid JSON on its own, but whose brackets balance, is skipped like any odd record. A broken outer object (truncated, unbalanced brackets, data after the end) fails the Sync as `invalid-response` ("Wordfence feed: The feed ended before its closing '}'"). Records stored before the failure stay (they are real records), but the cursor and ETag are not saved, so the next Sync reads the whole feed again.
- `WORDFENCE_MAX_RESPONSE_BYTES` stays 256 MiB. It is no longer a memory limit, only a stop for a runaway download, at about twice the feed's size.

### A Category can watch every plugin or every theme (`watch-all`)

The user asked to filter Wordfence by Category. The rule: a Catalog Category may be marked

```yaml
categories:
  - name: WordPress plugins
    watch-all: [wordpress-plugin]
```

and Wordfence then keeps **every** plugin record it has, not only the slugs the Catalog lists; `[wordpress-theme]` does the same for themes, and a Category may list both. Unmarked Categories keep the listed-slugs rule, and WordPress core is kept exactly as before (by its CPE).

- `watch-all` takes only `wordpress-plugin` and `wordpress-theme` (`WATCH_ALL_KINDS`): it means something only for a Source that lists every item of a kind. Any other value is a Catalog error, and the database refuses it too (`categories_watch_all_check`).
- It is stored on the Category (`categories.watch_all`), read by the runner (`readCatalogWatchAll`) and passed to `sync()` as `watchAll`, next to `identifiers`. A Source that does not list every item ignores it.
- It is part of Wordfence's catalog key, so marking or unmarking a Category makes the next Sync read the whole feed (no ETag), just as a slug change does. Unmarked, the key is the same as before `watch-all` existed, so existing cursors stay valid.
- It decides what is stored, not which Product a record belongs to. A plugin no Product lists is stored as a Source Record and has no Product until one is added (matching, ADR-0005).
- Like any Category, a marked Category missing from the file is left in the database as it was (ADR-0004). To turn `watch-all` off, remove the field and load the file again.
- It is off in `catalog/starter.yaml`: every plugin is tens of thousands of records.

## Decided

- **Joomla later, no Wordfence blog.** Joomla's feed has a fixture and tests but is not in the starter catalog until Joomla is a starter Product. The Wordfence blog stays out: it covers many Products, while a feed belongs to one (ADR-0012).
- **Feeds are read when the server starts, until the Admin UI exists.** A feed added to or removed from the Catalog takes effect at the next server start or `bun run sync`. The Admin UI (ADR-0015) will reload them when it edits the Catalog.

## Consequences

- Feed changes in the Catalog need a server restart (or the next `bun run sync`) to take effect (see Decided).
- A Wordfence Sync reads the feed once a day in flat memory; only the download size and time are bounded.
- Starter catalog: Laravel gains its GitHub `releases.atom`. Joomla's and the Wordfence blog's feeds have fixtures and tests but are not in the starter catalog (see Decided).

## Security

- SSRF: one host per feed Source, every hop DNS-checked; redirects to other hosts or private addresses refused (ADR-0022, ADR-0023).
- XML: DOCTYPE refused, entities never expanded, sizes capped; HTML reduced to plain text before storing.
- The Wordfence key stays in `Secret` until the fetch layer sets the header, and is dropped on a cross-host redirect. Error messages are ours.
- The streamed Wordfence body goes through the same SSRF guard, size limit and timeout as a buffered one; one record is capped at 4 M characters, and the reader never evaluates anything (it only finds record boundaries; `JSON.parse` does the rest).
