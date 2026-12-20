# The public read API: routes, filters, cursor pages and one error shape

Status: Accepted. Refines ADR-0001, ADR-0015 and ADR-0016 for Wave 4.

The website (ADR-0016), and later the native apps, read everything through `/api` on `apps/server` (ADR-0001). The contract is zod schemas in `packages/core/src/api/`, one file per area, so the server and the website share the same types and validation. Responses send dates as ISO 8601 strings; a client that runs `schema.parse(json)` gets `Date`s back, and the server sends `schema.encode(value)`, which also drops any field the contract does not list.

## Routes

All are `GET`, public and read-only (ADR-0015).

| Route                                | Returns                                                                                                                                                                                                                                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/api/advisories`                    | The latest Advisories matched to the Catalog, newest published first, filtered and paged (below).                                                                                                                                                                                                      |
| `/api/advisories/:id`                | One Advisory by its display ID or any Alias (case as `parseAlias` makes it): Aliases, every Source's scores, affected versions, references, Matched Products, and each Source Record with its link and attribution (ADR-0014). The response's `id` is the display ID; the website moves its URL there. |
| `/api/advisories/:id/source-records` | The raw Source Records it was built from, for the collapsed "Raw source records" section. Untrusted: shown only as escaped text.                                                                                                                                                                       |
| `/api/bulletins`                     | The latest Bulletins, newest first, filtered by `category` or `product`, paged like Advisories.                                                                                                                                                                                                        |
| `/api/categories`                    | Every Category with its Product count, by name.                                                                                                                                                                                                                                                        |
| `/api/categories/:slug`              | One Category and its Products.                                                                                                                                                                                                                                                                         |
| `/api/products?slug=`                | Products by a comma list of up to 200 slugs, by name; slugs not in the Catalog are left out (ADR-0032).                                                                                                                                                                                                |
| `/api/products/:slug`                | One Product: its Categories, Identifiers and feeds. Its Advisories and Bulletins come from the two lists with `?product=`.                                                                                                                                                                             |
| `/api/search?q=`                     | The header search: Products and Categories whose name or slug contains `q` (10 each), and the Advisory whose display ID or Alias is exactly `q`.                                                                                                                                                       |
| `/api/sources`                       | Every Source with its attribution (name, homepage, terms, notice, licence) and health (status, last attempt and success, last error, syncing), for /about.                                                                                                                                             |

`/api/catalog` stays for the placeholder page until `apps/web` replaces it.

## Advisory filters

`severity` (comma list), `exploited=true`, `category` (slug), `product` (comma list of up to 200 slugs, so the Following view is one request), `source` (Source ID), `publishedFrom` and `publishedTo` (a UTC date or ISO date-time, both inclusive: `publishedTo=2026-12-10` includes that whole day), `q` (words in the title or description, Postgres full-text search, or an exact Alias) and `possible=true`. Filters combine with AND; within a list, any value matches.

The list shows only Advisories with at least one Match: NVD, the CVE List and GitHub store every vulnerability, not only the Catalog's (ADR-0028). Possible (keyword) Matches neither qualify an Advisory nor appear in its Product chips unless `possible=true` (ADR-0005). `category` and `product` apply to the same Match.

## Pages

Lists sort by published date, newest first, Advisories without one last, then by database ID (ADR-0016). `limit` is 1 to 100, default 50. A response holds `items` and `nextCursor`; pass `nextCursor` back as `cursor` for the next page, and it is null on the last one. The cursor is the last item's published date and ID, so a page never skips or repeats an item when newer ones arrive, and the query walks an index (`advisories_published_id_idx`) instead of counting an offset.

## Errors

Every error from `/api` is JSON: `{ "error": { "code", "message", "fields"? } }`, with `code` one of `invalid-request` (400), `not-found` (404), `rate-limited` (429, with `Retry-After` in seconds) or `internal-error` (500). The message is our own fixed text and `fields` names the query or path fields that failed, so a response never echoes what the request sent. Unknown query fields are ignored.

## Caching

Data changes only when a Sync stores something (ADR-0008), so a successful response carries `Cache-Control: public, max-age=60, stale-while-revalidate=300` and a CDN can serve most requests (ADR-0015). Errors carry `no-store`.

## Considered options

- **Offset pages (`page=3`).** Simple, but they skip or repeat rows as Syncs add Advisories, and a deep offset scans every row before it.
- **One Product response holding its first page of Advisories.** Saves a request, but makes two ways to read the same list. The Product page calls the Advisory list with `?product=`.
- **Severity counts and stat tiles in the list response.** Left for a later change; see the pull request's decisions.

## Security

Every query and path value is checked with zod before it reaches a query, and SQL goes only through Drizzle (ADR-0022). Text search uses `websearch_to_tsquery`, which accepts any text, and `LIKE` patterns escape `%` and `_`. Attribution text comes from our own Source definitions, never from Source data (ADR-0014). Raw payloads are returned as JSON data only.

Each client IP may make `API_REQUESTS_PER_MINUTE` requests to `/api` (default 300) in a fixed one-minute window (ADR-0015, ADR-0022); more get a 429. The client IP is the socket address. `X-Forwarded-For` and similar headers are ignored, because any client can send them, unless `TRUSTED_PROXY_IP_HEADER` names the header the site's own proxy or CDN sets, such as `CF-Connecting-IP`. Set it only when every request comes through that proxy. If that header holds a list, the right-most entry, the one the proxy added, is used; entries to its left come from the client. An IPv6 client is counted by its /64, because one connection usually gets a whole /64, and an IPv4-mapped address counts as its IPv4 address. Counts live in the server's memory, for at most 10,000 IPs at once (the oldest are dropped first), and IPs are never stored or logged. Each server instance counts on its own, so running more than one needs shared counts first.
