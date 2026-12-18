# @sti/core

The domain and the fetching engine, with no web framework inside (ADR-0003). The server, the website and any future app depend on this package; it depends on none of them.

Planned layout:

```
src/
  domain/        Category, Product, Identifier, Advisory, Alias, Bulletin, Match
  sources/       The Source interface (ADR-0013) and one adapter per Source: CVE List, OSV, NVD, GitHub, KEV, Feed, Wordfence, Scrape
  ingest/        The shared runner: Syncs, cursors, rate limits, conditional requests (ADR-0008)
  merge/         Source Records into Advisories by Alias (ADR-0007)
  matching/      Advisories to Products in three tiers (ADR-0005)
  catalog/       Loading and validating catalog seed files
  store/         Drizzle schema and repositories for PGlite and Postgres (ADR-0009)
```
