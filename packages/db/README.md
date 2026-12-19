# @sti/db

Storage (ADR-0020): the Drizzle schema, committed SQL migrations, a client for PGlite or a Postgres server through `Bun.sql`, and the catalog loader. Bun-only; never imported by the website.

```
src/schema.ts                        every table; edit this, then `bun run db:generate`
migrations/                          generated SQL, committed, never edited once applied
src/jsonb-column.ts                  the JSONB column type every table uses (works the same on both drivers)
src/claim-pglite-data-dir.ts         one process per PGlite folder (a lock file named after its PID)
src/open-db.ts                       openDb({ kind: "pglite" | "postgres" }), dbConfigFromEnv(env)
src/catalog/read-catalog-file.ts     read and validate a catalog YAML file
src/catalog/load-catalog-into-db.ts  loadCatalog(db, catalog): idempotent upsert
src/sync/sync-state-store.ts         registerSource, the Sync lease, readSyncState, recordSyncSuccess/Failure/NeedsKey
src/sync/store-source-records.ts     storeSourceRecords(db, sourceId, records): idempotent upsert by external ID
src/sync/record-source-skips.ts      recordSourceSkips(db, sourceId, skips, now), readSourceSkips: what a Sync left out (ADR-0024)
src/sync/read-source-health.ts       readSourceHealth(db): each Source's status and last Sync
src/sync/read-catalog-identifiers.ts readCatalogIdentifiers(db): every Identifier, once
src/advisories/rebuild-advisories.ts rebuildAdvisories(db, { readers, now }): merge and match every stored record, writing only changes (ADR-0026)
src/advisories/read-advisory-drafts.ts      each Source's reader over its stored records; unreadable ones freeze their Advisory
src/advisories/read-latest-kev-catalog.ts   the stored KEV catalog list: the only CVEs that are Exploited
src/advisories/save-merged-advisories.ts    Advisories, Aliases, record links and merge conflicts
src/advisories/save-matches.ts              Matches (advisory_products), keeping when each was first matched
src/advisories/read-catalog-match-index.ts  the Catalog's Identifiers, indexed for matching
src/sync/read-catalog-watch-all.ts   readCatalogWatchAll(db): the kinds any Category watches in full (ADR-0027)
src/sync/read-catalog-feeds.ts       readCatalogFeeds(db): every Catalog feed and its Product
src/sync/store-bulletins-from-feed-records.ts  rebuilds a feed Source's Bulletins from its records
src/test-database.ts                 createTestDb(): a fresh migrated PGlite for a DB test file
src/cli/                             `bun run db:migrate`, `bun run catalog:load`
```
