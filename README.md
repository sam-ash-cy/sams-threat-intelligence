# Sam's Threat Intelligence

A lightweight, modular threat intelligence dashboard. It pulls the newest vulnerability information for the technologies you care about (PHP, WordPress and thousands more) from public APIs and feeds, and shows it grouped by category.

Status: **Wave 1, foundations.** The domain model, database schema, catalog loader, tests and CI exist, plus a small local web server that lists the Catalog. No Sources or real website yet.

## Quick start

You need [Bun](https://bun.com) 1.5 (the exact version is in `package.json` → `packageManager`). Nothing else: the database is PGlite, Postgres running inside Bun.

```sh
bun run setup     # install dependencies, create ./data/pglite, load catalog/starter.yaml
bun run check     # lint, typecheck and every test: run this before pushing
```

## Try the site locally

**In Docker (closest to hosting).** With [Docker Desktop](https://www.docker.com/products/docker-desktop/) running:

```sh
bun run site:up     # build and start the site and a Postgres database
                    # then open http://localhost:3000
bun run site:logs   # watch the site's output (Ctrl+C to stop watching)
bun run site:down   # stop it; the data is kept for next time
```

Run `bun run site:up` again after changing code: it rebuilds the image. The site is only reachable from your own machine.

**Without Docker (fastest while coding).** `bun run dev` loads the starter catalog into PGlite and serves on http://localhost:3000, restarting whenever you save a file.

What you will see for now: every Category and its Products, `/api/catalog` (the same as JSON) and `/health`. The real website (ADR-0016) replaces this page in a later wave.

Optional: copy `.env.example` to `.env` (Bun reads it automatically). Every key is optional.

## Commands

| Command                         | What it does                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| `bun run setup`                 | Install with the frozen lockfile and load the starter catalog                      |
| `bun run dev`                   | Run the site on http://localhost:3000 with PGlite, restarting on every save        |
| `bun run site:up` / `site:down` | Start / stop the site and Postgres in Docker on http://localhost:3000              |
| `bun run site:logs`             | Follow the Docker site's output                                                    |
| `bun run check`                 | Lint + typecheck + all tests (what CI checks)                                      |
| `bun run lint` / `lint:fix`     | Biome lint and format check / apply fixes                                          |
| `bun run typecheck`             | `tsc --noEmit` for every package                                                   |
| `bun test`                      | All tests. Add `--parallel` to use every core                                      |
| `bun run test:unit` / `test:db` | Only unit tests / only `*.db.test.ts`                                              |
| `bun run test:coverage`         | Tests with coverage, checked against the thresholds in `scripts/merge-coverage.ts` |
| `bun run test:timings`          | Refresh `test-timings.json`, which balances CI shards                              |
| `bun run catalog:load [file]`   | Validate a catalog file and load it into the database (idempotent)                 |
| `bun run db:migrate`            | Apply migrations to the configured database                                        |
| `bun run db:generate`           | After editing `packages/db/src/schema.ts`: write a new SQL migration               |
| `bun run db:reset`              | Delete the local PGlite data and reload the starter catalog                        |
| `bun run pg:up` / `pg:down`     | Start / stop an optional local Postgres server (Docker Compose)                    |
| `bun run test:pg`               | Run the DB tests' Postgres-server checks against it                                |
| `bun run pg:psql`               | Open `psql` in that server                                                         |

### Using a real Postgres server locally

PGlite is the default. To try the hosted setup (Postgres through `Bun.sql`), with Docker running:

```sh
bun run pg:up
DATABASE_URL=postgres://sti:sti@127.0.0.1:5432/sti bun run catalog:load
bun run test:pg
bun run pg:down
```

## Where everything is

Each file is named for what it does. Tests sit beside the code they test: `foo.ts` → `foo.test.ts`, or `foo.db.test.ts` when the test needs a database.

```
apps/
  server/                         the web server (Hono on Bun)
    src/start-server.ts             entry point: reads settings, opens the database, listens
    src/create-app.ts               every URL the server answers and the security headers
    src/read-catalog-overview.ts    database query: each Category with its Products
    src/pages/catalog-overview-page.ts  the HTML page shown at /
  web/                            the real website, React + Vite (placeholder, ADR-0016)

packages/
  core/                           @sti/core: the domain, no framework or database
    src/domain/                     the concepts in CONTEXT.md as types and small functions
      catalog.ts                      Product, Category, Catalog
      identifier.ts                   Identifier kinds, how sure a Match is, lookup keys
      advisory.ts                     Advisory, Alias (CVE/GHSA ids), Severity, Match, Bulletin
      source.ts                       Source Routes, Source Records, Coverage
      slug.ts                         turns a name into a URL-safe slug
    src/catalog/
      catalog-file-schema.ts          the allowed shape of a catalog YAML file
      validate-catalog.ts             checks a catalog file and explains each mistake
    src/config/
      load-env.ts                     reads and checks settings from environment variables
      secret.ts                       wraps a password or key so it is never printed
    src/security/
      check-public-url.ts             rejects URLs that point at private or local machines
  db/                             @sti/db: the database
    src/schema.ts                   every table; edit it, then `bun run db:generate`
    migrations/                     generated SQL that creates the tables (never hand-edited)
    src/open-db.ts                  connects to PGlite or a Postgres server
    src/catalog/read-catalog-file.ts      reads a catalog YAML file from disk
    src/catalog/load-catalog-into-db.ts   saves a Catalog into the database (safe to repeat)
    src/cli/                        the `db:migrate` and `catalog:load` commands
    src/test-database.ts            createTestDb(): a fresh empty database for one test file
  testing/                        @sti/testing: helpers used only by tests
    src/test-data-builders.ts       aCatalog(), aProduct()... to make test data quickly
    src/block-network.ts            makes any real internet request in a test fail at once
    src/test-preload.ts             turns the network block on before every test file

catalog/starter.yaml              the starting Categories and Products
scripts/merge-coverage.ts         combines test coverage from CI shards and checks the minimum
docs/adr/                         architecture decisions and why they were made
Dockerfile, compose.yaml          run the site and Postgres locally in Docker
.github/workflows/                CI (tests, Docker site), CodeQL, secret and dependency scans
```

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
