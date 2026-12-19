# Postgres everywhere: PGlite on your machine, a Postgres server when hosted

Status: Superseded by ADR-0020.

Running locally uses PGlite: Postgres compiled to WebAssembly, running inside the Node process and storing its data in a folder, with nothing to install. The hosted site uses an ordinary Postgres server. Both are Postgres, so there is one schema, one SQL dialect and one set of features, including full-text search for the scale phase. The schema is written in TypeScript with the Drizzle ORM, which has drivers for both (`drizzle-orm/pglite` and `drizzle-orm/node-postgres`). Switching between them is configuration.

## Considered options

- **SQLite locally and Postgres when hosted.** Rejected: Drizzle defines tables separately for each database (`sqliteTable` and `pgTable`), so there would be two schemas to keep in step, and every query would be limited to features both support.
- **A Postgres server from day one.** Rejected: anyone trying the project would first have to install and run a database server.
- **A document store.** Rejected: the data is relational. Products belong to many Categories, Advisories match many Products, and Advisories merge many Source Records.

## Consequences

PGlite allows one connection at a time. That suits one server process; the hosted site uses the Postgres server.

## Security

Superseded by ADR-0020; security notes are there and in ADR-0022.
