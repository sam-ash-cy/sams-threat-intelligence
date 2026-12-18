# SQLite on your machine, Postgres when hosted, through Drizzle

Running locally uses SQLite: one file, nothing to install. A hosted deployment uses Postgres. The schema is written once in TypeScript with the Drizzle ORM, and code in `packages/core` uses only features both databases support, so switching is a configuration change, not a rewrite.

## Considered options

- **Postgres from day one.** Rejected: anyone trying the project would first need a database server.
- **A document store.** Rejected: the data is relational. Products belong to many Categories, Advisories match many Products, and Advisories merge many Source Records.
