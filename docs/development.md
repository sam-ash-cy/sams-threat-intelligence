# Development

## Set up

You need [Bun](https://bun.com) 1.5 (the exact version is `packageManager` in
`package.json`). Nothing else: the local database is PGlite, Postgres running inside
Bun. Docker is needed only for the Docker site and the optional Postgres server.

```sh
bun run setup     # install dependencies, create ./data/pglite, load every file in catalog/
```

Optional: copy `.env.example` to `.env` (Bun reads it automatically). Every key is
optional; a Source whose key is missing is skipped. Never commit `.env`.

## Run

**Without Docker (fastest while coding).**

```sh
bun run web:build   # build the website once into apps/web/dist
bun run dev         # the site on http://localhost:3000, restarting on every save
bun run web:dev     # optional, beside it: live reload on http://localhost:5173
```

Advisories appear once Sources have synced: `bun run sync` (stop `bun run dev`
first when using PGlite), or `bun run sync osv` for one Source.

**In Docker (closest to hosting).** With Docker Desktop running:

```sh
bun run site:up     # build and start the site and Postgres, then open http://localhost:3000
bun run site:logs   # follow the site's output
bun run site:down   # stop it; the data is kept for next time
```

Run `bun run site:up` again after changing code: it rebuilds the image. The site is
reachable only from your own machine. CI builds this Docker site and checks its
pages, so `site:up` must keep working. When a pull moves Postgres to a new major
version, follow [Upgrade Postgres](operations.md#upgrade-postgres) before `site:up`,
or the site starts on an empty database.

## Test

```sh
bun run check       # lint, typecheck and every test: run before every commit
bun test path       # a subset
bun run web:e2e     # browser tests (Playwright) against a fixture API, with axe checks
```

- Unit tests are `foo.test.ts`: pure, no database, no network.
- Database tests are `foo.db.test.ts` and use `createTestDb()` from `@sti/db/testing`.
- Build test data with the `@sti/testing` builders. Real network is blocked in
  tests; Sources are tested against recorded responses in their `fixtures/`.
- `PLAYWRIGHT_CHROME_PATH` points the browser tests at a local Chrome; without it,
  run `bunx playwright install chromium` once. `E2E_API_PORT` and `E2E_WEB_PORT`
  change their ports.
- `bun run --cwd apps/web e2e:screenshots` takes full-page screenshots of the
  fixture site at 375, 768 and 1440 px.

## Change the database

After editing `packages/db/src/schema.ts`, run `bun run db:generate` and commit the
new SQL migration. Migrations are never edited by hand.

To try a real Postgres server instead of PGlite:

```sh
bun run pg:up
DATABASE_URL=postgres://sti:sti@127.0.0.1:5432/sti bun run catalog:load
bun run test:pg
bun run pg:down
```

## Add a Source

Write the adapter in `packages/core/src/sources/adapters/<source-id>/`, with its
allowed hosts, attribution, terms and `matchesOn`. Test it against recorded
responses in `fixtures/`. A Source whose records are vulnerabilities also exports an
Advisory draft reader (`<source-id>-advisory-draft-reader.ts`) that turns one stored
record into an `AdvisoryDraft`, or `null` for a withdrawn record. Register both in
`@sti/sync` (`registered-sources.ts` and `registered-advisory-draft-readers.ts`).

## Rules

- Bun only, never npm, npx or node.
- Name every file and function for what it does (`load-catalog-into-db.ts`), not for
  its kind (`utils.ts`). Add a folder to [folder-structure.md](folder-structure.md)
  and a page to [pages.md](pages.md) when you add one.
- `packages/core` stays runtime-neutral: no `Bun.*`, `node:*`, DOM or database imports.
- Follow [security.md](security.md). Use the words in [CONTEXT.md](../CONTEXT.md).

## Every command

| Command                         | What it does                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `bun run setup`                 | Install with the frozen lockfile and seed the catalog files once                                             |
| `bun run dev`                   | Run the site on http://localhost:3000 with PGlite, restarting on every save                                  |
| `bun run web:dev`               | Run the website with live reload on http://localhost:5173, using `bun run dev`'s API                         |
| `bun run web:build`             | Build the website into apps/web/dist, which `bun run dev` then serves                                        |
| `bun run web:e2e`               | Browser tests (Playwright) of the visitor tasks and axe checks, against a fixture API; no database           |
| `bun run site:up` / `site:down` | Start / stop the site and Postgres in Docker on http://localhost:3000                                        |
| `bun run site:logs`             | Follow the Docker site's output                                                                              |
| `bun run check`                 | Lint + typecheck + all tests (what CI checks)                                                                |
| `bun run lint` / `lint:fix`     | Biome lint and format check / apply fixes                                                                    |
| `bun run typecheck`             | `tsc --noEmit` for every package                                                                             |
| `bun test`                      | All tests. Add `--parallel` to use every core                                                                |
| `bun run test:unit` / `test:db` | Only unit tests / only `*.db.test.ts`                                                                        |
| `bun run test:coverage`         | Tests with coverage, checked against the thresholds in `scripts/merge-coverage.ts`                           |
| `bun run test:timings`          | Refresh `test-timings.json`, which balances CI shards                                                        |
| `bun run catalog:load [file]`   | Validate a catalog file and import it into the database (idempotent; `--new-only` adds only missing entries) |
| `bun run catalog:load-all`      | Load every file in `catalog/`, in dependency order (`--new-only` adds only missing entries)                  |
| `bun run catalog:seed-taxonomy` | Load the navigation taxonomy, `catalog/taxonomy.yaml`, into the database; safe to repeat                     |
| `bun run catalog:export [file]` | Write the Catalog in the database to a catalog YAML file (default `catalog/export.yaml`)                     |
| `bun run sync [sourceId]`       | Sync all Sources now, one, or `'feed:*'`. With PGlite, stop `bun run dev` first                              |
| `bun run rebuild-advisories`    | Merge stored Source Records into Advisories and match them to Products                                       |
| `bun run admin:hash-password`   | Ask for the Admin password (never on the command line) and print its `ADMIN_PASSWORD_HASH` line for `.env`   |
| `bun run db:migrate`            | Apply migrations to the configured database                                                                  |
| `bun run db:generate`           | After editing `packages/db/src/schema.ts`: write a new SQL migration                                         |
| `bun run db:reset`              | Delete the local PGlite data and reload the catalog files                                                    |
| `bun run pg:up` / `pg:down`     | Start / stop an optional local Postgres server (Docker Compose)                                              |
| `bun run test:pg`               | Run the DB tests' Postgres-server checks against it                                                          |
| `bun run pg:psql`               | Open `psql` in that server                                                                                   |
| `bun run db:back-up [folder]`   | Dump the Docker site's database into `backups/`, keeping 30 days (docs/operations.md)                        |
| `bun run db:test-restore`       | Restore a fresh dump into a throwaway database and check it against the live one                             |
| `bun run launch:check`          | List what still stops the public launch in this environment and database (docs/launch-checklist.md)          |
