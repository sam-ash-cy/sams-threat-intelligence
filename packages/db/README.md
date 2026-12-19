# @sti/db

Storage (ADR-0020): the Drizzle schema, committed SQL migrations, a client for PGlite or a Postgres server through `Bun.sql`, and the catalog loader. Bun-only; never imported by the website.

```
src/schema.ts                        every table; edit this, then `bun run db:generate`
migrations/                          generated SQL, committed, never edited once applied
src/open-db.ts                       openDb({ kind: "pglite" | "postgres" }), dbConfigFromEnv(env)
src/catalog/read-catalog-file.ts     read and validate a catalog YAML file
src/catalog/load-catalog-into-db.ts  loadCatalog(db, catalog): idempotent upsert
src/test-database.ts                 createTestDb(): a fresh migrated PGlite for a DB test file
src/cli/                             `bun run db:migrate`, `bun run catalog:load`
```
