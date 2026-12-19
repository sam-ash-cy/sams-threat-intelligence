# Sam's Threat Intelligence

A lightweight, modular threat intelligence dashboard. It pulls the newest vulnerability information for the technologies you care about (PHP, WordPress and thousands more) from public APIs and feeds, and shows it grouped by category.

Status: **Wave 1, foundations.** The domain model, database schema, catalog loader, tests and CI exist. No Sources, server or website yet.

## Quick start

You need [Bun](https://bun.com) 1.5 (the exact version is in `package.json` → `packageManager`). Nothing else: the database is PGlite, Postgres running inside Bun.

```sh
bun run setup     # install dependencies, create ./data/pglite, load catalog/starter.yaml
bun run check     # lint, typecheck and every test: run this before pushing
```

Optional: copy `.env.example` to `.env` (Bun reads it automatically). Every key is optional.

## Commands

| Command                         | What it does                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `bun run setup`                 | Install with the frozen lockfile and load the starter catalog                |
| `bun run check`                 | Lint + typecheck + all tests (what CI checks)                                |
| `bun run lint` / `lint:fix`     | Biome lint and format check / apply fixes                                    |
| `bun run typecheck`             | `tsc --noEmit` for every package                                             |
| `bun test`                      | All tests. Add `--parallel` to use every core                                |
| `bun run test:unit` / `test:db` | Only unit tests / only `*.db.test.ts`                                        |
| `bun run test:coverage`         | Tests with coverage, checked against the thresholds in `scripts/coverage.ts` |
| `bun run test:timings`          | Refresh `test-timings.json`, which balances CI shards                        |
| `bun run catalog:load [file]`   | Validate a catalog file and load it into the database (idempotent)           |
| `bun run db:migrate`            | Apply migrations to the configured database                                  |
| `bun run db:generate`           | After editing `packages/db/src/schema.ts`: write a new SQL migration         |
| `bun run db:reset`              | Delete the local PGlite data and reload the starter catalog                  |
| `bun run pg:up` / `pg:down`     | Start / stop an optional local Postgres server (Docker Compose)              |
| `bun run test:pg`               | Run the DB tests' Postgres-server checks against it                          |
| `bun run pg:psql`               | Open `psql` in that server                                                   |

### Using a real Postgres server locally

PGlite is the default. To try the hosted setup (Postgres through `Bun.sql`), with Docker running:

```sh
bun run pg:up
DATABASE_URL=postgres://sti:sti@127.0.0.1:5432/sti bun run catalog:load
bun run test:pg
bun run pg:down
```

## Layout

```
apps/server         HTTP API and scheduled Sync worker: Hono on Bun (placeholder)
apps/web            Website: React + Vite, see ADR-0016 (placeholder)
packages/core       @sti/core: domain types, zod schemas, catalog parsing, env config. Runtime-neutral, no framework
packages/db         @sti/db: Drizzle schema, SQL migrations, PGlite/Bun.sql client, catalog loader, CLIs
packages/testing    @sti/testing: test-data builders and the test network guard
catalog             YAML seed files for Categories and Products
scripts             Repository scripts (coverage merge)
docs/adr            Architecture decision records
.github             CI, CodeQL, dependency review, secret scanning, Dependabot
```

Tests sit beside the code they test: `foo.ts` → `foo.test.ts`, or `foo.db.test.ts` when it needs a database.

## Where to start reading

- [`CONTEXT.md`](CONTEXT.md): the words this project uses, and what each one means.
- [`docs/adr/`](docs/adr/): the architecture decisions and the reasons for them. Start with 0019 to 0022 for the tooling, database, testing and security foundations.
- [`SECURITY.md`](SECURITY.md): how to report a vulnerability.

## Roadmap

1. **Testing phase:** just the Admin, locally, with the handful of Products in `catalog/starter.yaml`. Sources are queried per Product, and the dashboard works end to end. ADRs 0001 to 0014 and 0019 to 0022.
   - **Wave 1 (done):** Bun workspaces, strict TypeScript, domain model, Postgres schema and migrations, catalog loader, test infrastructure, CI and security workflows.
   - **Next:** the Source runner and first adapters (ADR-0013), merging and matching (ADR-0005, ADR-0007), then the server API and the website.
2. **Public MVP:** the website opens to everyone, with no accounts. The Admin curates one shared Catalog, and Visitors can Follow and Suggest Products. ADRs 0015 and 0016.
3. **Scale phase, done last:** thousands of Products, with the Catalog moved into the database and Sources synced in bulk and matched locally. ADRs 0017 and 0018.
