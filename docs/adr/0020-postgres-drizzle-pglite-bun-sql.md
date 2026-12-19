# Postgres with Drizzle: PGlite locally and in tests, Bun.sql when hosted

Status: Accepted. Supersedes ADR-0009, re-validated for Bun (ADR-0019).

The database is **Postgres** everywhere. Locally and in tests it is **PGlite**, Postgres compiled to WebAssembly running inside the Bun process. When hosted it is an ordinary Postgres server reached through **Bun's built-in `Bun.sql` client**. The schema is written once in TypeScript with **Drizzle ORM**, and **drizzle-kit** generates SQL migrations that are committed in `packages/db/migrations`. Which target is used is configuration only: no `DATABASE_URL` means PGlite in `PGLITE_DATA_DIR`; a `DATABASE_URL` means the server.

## Why Postgres

- **Full-text search** over titles and descriptions for the scale phase, built in.
- **JSONB** stores raw Source Records exactly as fetched (ADR-0007) and can still be queried and indexed.
- **Concurrent writers:** the Sync worker and the API write at the same time once hosted; Postgres handles that, SQLite does not well.
- **Hosted anywhere:** every platform and VPS offers managed or self-run Postgres.
- The data is relational: Products in many Categories, Advisories matching many Products, Advisories merged from many Source Records.

## Why PGlite locally and in tests

- **No server to install:** clone, `bun install`, run.
- **A throwaway database per test file.** Each DB test file gets its own in-memory database, so files never share state and can run in parallel and across CI shards in any order. This is what lets the suite grow to thousands of tests (ADR-0021). Creating and migrating a PGlite takes about 1.5 s, so the test helper migrates once into a template (`dumpDataDir`) cached under `node_modules/.cache`, keyed by a hash of the migrations, and each test file restores from it (`loadDataDir`) in about 0.25 s.
- It is real Postgres, so tests exercise the same SQL, constraints and JSONB as production.

**Verified on Bun 1.5.0 with PGlite 0.6.3 and drizzle-orm 0.45.4:** migrations, upserts with `ON CONFLICT`, partial unique indexes, JSONB, transactions and dump/restore all work. The same migrations and catalog loader were also run against Postgres 17 through `Bun.sql`; CI runs that test on every push.

## Why Drizzle

- **One TypeScript schema** gives both the row types and the SQL migrations (drizzle-kit); migrations are plain SQL files that can be reviewed.
- **Thin:** queries are SQL-shaped and always parameterised; no query engine binary, no code generation step.
- Drivers for both targets: `drizzle-orm/pglite` and `drizzle-orm/bun-sql`.

## Considered options

- **SQLite (`bun:sqlite`) locally, Postgres hosted.** Rejected as in ADR-0009: Drizzle defines tables per dialect, so two schemas, and queries limited to what both support.
- **Postgres in Docker for tests.** Works (the optional `compose.yaml` provides one), but needs Docker running and per-file databases on a shared server; PGlite is faster to isolate and needs nothing installed.
- **Prisma.** A separate schema language, a generated client and a query engine; heavier than needed.
- **Kysely.** A good typed query builder, but no schema definition or migration generation.
- **`postgres.js` or `pg` as the hosted driver.** Fine, but `Bun.sql` is built in, so one dependency fewer.

## Consequences

- PGlite allows one connection at a time; it suits one local process. Production uses the server, and `NODE_ENV=production` requires `DATABASE_URL`.
- Every natural key has a unique constraint, so every write is an idempotent upsert. Timestamps are `timestamptz`.
- Schema changes: edit `packages/db/src/schema.ts`, run `bun run db:generate`, commit the SQL. Never edit an applied migration.

## Security

See ADR-0022: all queries go through Drizzle and are parameterised; `DATABASE_URL` is a secret wrapped so it cannot be logged.
