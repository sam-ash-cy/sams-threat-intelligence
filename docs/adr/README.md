# Architecture decision records

One decision per file. To change a decision, add a new ADR that supersedes the old one instead of rewriting history.

## Foundations and testing phase (a handful of Products)

- [0001](0001-web-app-first-behind-an-api.md) Start as a web app behind our own API; native apps come later
- [0002](0002-typescript-everywhere.md) TypeScript for the server, the web app and future apps
- [0003](0003-monorepo-with-framework-free-core.md) One repository, with a core package that knows no web framework
- [0004](0004-products-grouped-by-categories.md) Watch Products; Categories only group them
- [0005](0005-match-by-identifier.md) Match Advisories to Products by Identifier; keywords are a last resort
- [0006](0006-source-route-ladder.md) Prefer structured Sources; scrape only when nothing else exists
- [0007](0007-one-advisory-deduplicated-by-alias.md) One Advisory per vulnerability, merged by Alias, with raw records kept
- [0008](0008-sync-on-a-schedule-not-on-page-load.md) Sources are fetched on a schedule, never when a page loads
- [0009](0009-sqlite-locally-postgres-hosted.md) SQLite on your machine, Postgres when hosted, through Drizzle
- [0010](0010-keys-stay-on-the-server.md) API keys stay on the server, and the app runs without any
- [0011](0011-track-products-not-installed-versions.md) Track Products, not the versions you have installed

## Scale phase (thousands of Products, done last)

- [0012](0012-scale-catalog-lives-in-the-database.md) The Catalog lives in the database, YAML becomes an import format
- [0013](0013-scale-pull-in-bulk-and-match-locally.md) Sync everything that changed and match locally, not per Product
