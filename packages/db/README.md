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
src/sync/read-source-health.ts       readSourceHealth(db): each Source's status and last Sync
src/sync/read-catalog-identifiers.ts readCatalogIdentifiers(db): every Identifier, once
src/sync/read-catalog-watch-all.ts   readCatalogWatchAll(db): the kinds any Category watches in full (ADR-0027)
src/sync/read-catalog-feeds.ts       readCatalogFeeds(db): every Catalog feed and its Product
src/sync/store-bulletins-from-feed-records.ts  rebuilds a feed Source's Bulletins from its records
src/test-database.ts                 createTestDb(): a fresh migrated PGlite for a DB test file
src/cli/                             `bun run db:migrate`, `bun run catalog:load`
```
