# Feed Sources and Wordfence: one Source per feed, safe XML, a large keyed download

Status: Accepted. Refines ADR-0012 (Bulletins), ADR-0006 (the feed and keyed Routes) and ADR-0023 (the Source interface: adds `maxResponseBytes` and `timeoutMs`; the fetch layer adds `skipStoredValidators`).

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
- **The feed is one JSON object of every vulnerability, over 100 MB.** It has no filter or paging that we know of. So the Source declares `maxResponseBytes` of 256 MiB and `timeoutMs` of 10 minutes (new optional fields on `Source`; at most 512 MiB and 10 minutes, inside the 15-minute lease, checked by `checkSourceDefinition`), syncs once a day, and asks with ETag / Last-Modified.
- **Testing phase filter.** It keeps only records for WordPress plugin and theme slugs in the Catalog, plus WordPress core when the Catalog has its CPE. This filters what is stored, as a per-Product query would; it does not decide which Product a record belongs to (ADR-0013). The cursor holds a hash of the slugs, and when the Catalog changes (or on the first Sync) it asks with `skipStoredValidators`: the stored ETag is not sent, so a new plugin gets its history at once, but the new ETag is kept, so the next unchanged day is a 304.
- A record without the expected shape is skipped, so one odd entry never blocks every WordPress Product; the Sync fails only if no record has the expected shape. The scale phase (ADR-0018) can drop the filter.
- Each stored record is the raw item, including its `copyrights` notices, which ADR-0014's attribution will need.

## Consequences

- Feed changes in the Catalog need a server restart (or the next `bun run sync`) to take effect.
- A Wordfence Sync holds the whole feed in memory once a day: a few hundred MB at peak. Revisit with a streaming JSON parser if the host is small.
- Starter catalog: Laravel gains its GitHub `releases.atom`. Joomla's and the Wordfence blog's feeds have fixtures and tests but are not in the starter catalog: Joomla is not a starter Product, and the Wordfence blog covers many Products, while a feed belongs to one (ADR-0012).

## Security

- SSRF: one host per feed Source, every hop DNS-checked; redirects to other hosts or private addresses refused (ADR-0022, ADR-0023).
- XML: DOCTYPE refused, entities never expanded, sizes capped; HTML reduced to plain text before storing.
- The Wordfence key stays in `Secret` until the fetch layer sets the header, and is dropped on a cross-host redirect. Error messages are ours.
