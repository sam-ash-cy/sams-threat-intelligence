# @sti/core

The domain and the ingestion engine, with no web framework inside (ADR-0003). The server, the web app and any future app depend on this package; it depends on none of them.

Planned layout:

```
src/
  domain/        Category, Product, Identifier, Advisory, Alias, Match
  sources/       Source base class and one adapter per source (OSV, NVD, GHSA, KEV, Feed, Wordfence, Scrape)
  ingest/        Sync runs, cursors, rate limiting, conditional requests
  matching/      Links Advisories to Products by Identifier (ADR-0005)
  catalog/       Loading and validating catalog seed files
  store/         Database schema and repositories (ADR-0010)
```
