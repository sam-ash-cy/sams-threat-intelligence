# Architecture decision records

One decision per file. To change a decision, add a new ADR that supersedes the old one instead of rewriting history.

## Foundations and testing phase (just the Admin, a handful of Products)

- [0001](0001-web-app-first-behind-an-api.md) Start as a web app behind our own API; native apps come later
- [0002](0002-typescript-everywhere.md) TypeScript for the server, the web app and future apps
- [0003](0003-monorepo-with-framework-free-core.md) One repository, with a core package that knows no web framework
- [0004](0004-products-grouped-by-categories.md) Watch Products; Categories only group them
- [0005](0005-match-by-identifier.md) Match Advisories to Products by Identifier, in three tiers of confidence
- [0006](0006-source-route-ladder.md) Prefer structured Sources; scrape only when nothing else exists
- [0007](0007-one-advisory-deduplicated-by-alias.md) One Advisory per vulnerability, merged by Alias, with raw records kept
- [0008](0008-sync-on-a-schedule-not-on-page-load.md) Sources are fetched on a schedule, never when a page loads
- [0009](0009-postgres-everywhere-pglite-locally.md) Postgres everywhere: PGlite on your machine, a Postgres server when hosted
- [0010](0010-keys-stay-on-the-server.md) API keys stay on the server, and the app runs without any
- [0011](0011-track-products-not-installed-versions.md) Track Products, not the versions you have installed
- [0012](0012-feed-items-are-bulletins.md) Feed items are Bulletins, not Advisories
- [0013](0013-one-source-interface.md) One Source interface for per-Product queries and bulk Syncs
- [0014](0014-attribute-every-source.md) Show where every piece of data came from, and follow each Source's terms

## Public MVP

- [0015](0015-one-shared-catalog-no-accounts.md) Just the Admin at first, then a public site with one shared Catalog and no accounts
- [0016](0016-website-ui.md) Website UI: a calm, dense advisory reader

## Scale phase (thousands of Products, done last)

- [0017](0017-scale-catalog-lives-in-the-database.md) The Catalog lives in the database, YAML becomes an import format
- [0018](0018-scale-pull-in-bulk-and-match-locally.md) Sync everything that changed and match locally, not per Product
