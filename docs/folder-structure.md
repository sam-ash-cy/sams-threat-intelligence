# Folder structure

A Bun workspace: two apps and four packages. Every file is named for what it does,
and tests sit beside the code they test (`foo.test.ts`, or `foo.db.test.ts` when
the test needs a database).

```text
.
├── apps/
│   ├── server/          the web server (Hono on Bun): the API, Atom feeds, the Admin API, the website's files
│   └── web/             the website (React, Vite, TanStack Router and Query, Tailwind); reads only /api
├── packages/
│   ├── core/            @sti/core: the domain, the API contract, Sources and merging; no framework or database
│   ├── db/              @sti/db: the Drizzle schema, SQL migrations, queries and the catalog loader
│   ├── sync/            @sti/sync: runs Syncs on a schedule and rebuilds Advisories
│   └── testing/         @sti/testing: test data builders and recorded Source records, for tests only
├── catalog/             the Catalog as YAML: the taxonomy, Vendors and Products by domain
├── docs/                these documents, the design rules, screenshots and the logo
├── scripts/             test coverage merging, release checks and notes, database backup and restore test
│   └── stand-in-docker/ a stand-in `docker` command, for the script tests only
├── .github/
│   ├── workflows/       CI (tests, Docker site, release), release pull request checks, CodeQL, dependency review, secret scan, Scorecard
│   ├── ISSUE_TEMPLATE/  the issue forms
│   └── actions/         shared CI steps
├── Dockerfile           the site image
├── compose.yaml         the site and Postgres in Docker (`bun run site:up`)
├── CHANGELOG.md         what changed in each release
├── CONTRIBUTING.md      how a change reaches main, and how a release is made
├── CONTEXT.md           the words the project uses, and what each means
└── SECURITY.md          how to report a vulnerability
```

## Inside each `src/`

| Folder                                            | What is in it                                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `apps/server/src/api`                             | the public read API routes, rate limits, Suggestions and browser error reports                                     |
| `apps/server/src/admin`                           | the Admin login, session and every Admin-only route                                                                |
| `apps/server/src/feeds`                           | the Atom feeds                                                                                                     |
| `apps/server/src/site`                            | the site name and logo: env, then the Admin's setting, then the default; `/api/site`                               |
| `apps/server/src/seo`                             | each page's server-rendered `<head>`, robots.txt and the sitemaps                                                  |
| `apps/server/src/logging`                         | request logs and optional error reporting                                                                          |
| `apps/web/src/pages`                              | one file per page (see [pages.md](pages.md))                                                                       |
| `apps/web/src/ui`                                 | the shared components: header, footer, tables, filters, pagination, severity                                       |
| `apps/web/src/api`                                | one query hook per API route, and the Admin's requests                                                             |
| `apps/web/src/filters`, `following`               | list filters kept in the URL; the followed list kept in the browser                                                |
| `apps/web/e2e`                                    | Playwright browser tests against a fixture API                                                                     |
| `packages/core/src/sources`                       | the Source interface, the guarded fetch layer and one adapter per Source                                           |
| `packages/core/src/merge`, `matching`             | turning Source records into Advisories, and matching them to Products                                              |
| `packages/core/src/ranking`                       | the Fix this first tiers and order                                                                                 |
| `packages/core/src/api`                           | the API contract as zod schemas, shared by server and website                                                      |
| `packages/core/src/catalog`, `category`           | catalog file validation; Category kinds and Advisory filters                                                       |
| `packages/core/src/config`, `security`, `logging` | `loadEnv` and `Secret`, URL and IP checks, the redacting logger                                                    |
| `packages/core/src/domain`, `site`                | the domain types (Advisory, Product, Identifier, Source); the site name, logo rules and page titles                |
| `packages/db/src`                                 | queries by area (advisories, bulletins, catalog, admin, site, sync, threats) and the CLIs                          |
| `packages/db/migrations`                          | generated SQL migrations; never edited by hand                                                                     |
| `packages/sync/src`                               | the Sync runner and schedule, the registered Sources, and the `sync`, `rebuild-advisories` and `launch:check` CLIs |
