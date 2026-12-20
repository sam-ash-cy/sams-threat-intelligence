# One search across Products, Advisories, Categories and Bulletins, in Postgres

Status: Accepted. Extends the ⌘K palette of ADR-0016 and the Advisory text search of ADR-0029.

## Context

Search today: the palette finds Products, Categories and IDs, and `GET /api/advisories?q=` searches Advisory titles and descriptions through a GIN index. The brief asks for search across everything, autocomplete and field filters (`kev:true`, `cwe:89`).

## Decision

- **`GET /api/search?q=`** returns results grouped by type (Products, Advisories, Categories, Bulletins, and reference profiles once ADR-0052 is built), at most 5 per group, each with its link.
- **IDs first:** a query shaped like a CVE, GHSA or other Alias is looked up in `aliases` and returned on top; a CWE ID opens its weakness Category.
- **Text:** a `tsvector` GIN index per table (titles, names, descriptions, Identifier values), ranked with `ts_rank`, plus a prefix match on Product and Category names for autocomplete. Thousands of Products are small enough for an indexed prefix match; `pg_trgm` only if typo tolerance is measured to matter.
- **Field filters:** `kev:true`, `cwe:89`, `epss>0.5`, `severity:critical`, `ecosystem:npm` and so on are parsed into the filter of ADR-0041 and compiled by the same code, so search and Categories never disagree. An unknown field is shown as plain text, not an error.
- **Saved searches and history stay in the browser,** as Following does (ADR-0015).

## Considered options

- **A search service (Meilisearch, Elasticsearch).** Rejected until Postgres measurably falls short (ADR-0038).
- **A second filter syntax for search.** Rejected: two parsers would drift.

## Consequences

Each new searchable table adds its index in the same migration that adds the table. The search route is rate-limited like the rest of the API (ADR-0029).

## Security

The query is capped in length and parsed in our code; terms are bound parameters through `websearch_to_tsquery` or `plainto_tsquery`, never concatenated (ADR-0022).
