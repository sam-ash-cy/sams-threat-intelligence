# Architecture decision records

One decision per file. To change a decision, add a new ADR that supersedes the old one instead of rewriting history, and mark the old one's status line. Superseded: 0009 (by 0020); partly superseded: 0001, 0002 and 0003 (by 0019), and 0008 (by 0023), the OSV part of 0024 and the Wordfence filter of 0027 (by 0037); the build order in 0015, 0017 and 0018 (by 0031).

## Foundations and testing phase (just the Admin, a handful of Products)

- [0001](0001-web-app-first-behind-an-api.md) Start as a web app behind our own API; native apps come later
- [0002](0002-typescript-everywhere.md) TypeScript for the server, the web app and future apps
- [0003](0003-monorepo-with-framework-free-core.md) One repository, with a core package that knows no web framework
- [0004](0004-products-grouped-by-categories.md) Watch Products; Categories only group them
- [0005](0005-match-by-identifier.md) Match Advisories to Products by Identifier, in three tiers of confidence
- [0006](0006-source-route-ladder.md) Prefer structured Sources; scrape only when nothing else exists
- [0007](0007-one-advisory-deduplicated-by-alias.md) One Advisory per vulnerability, merged by Alias, with raw records kept
- [0008](0008-sync-on-a-schedule-not-on-page-load.md) Sources are fetched on a schedule, never when a page loads
- [0009](0009-postgres-everywhere-pglite-locally.md) (superseded by 0020) Postgres everywhere: PGlite on your machine, a Postgres server when hosted
- [0010](0010-keys-stay-on-the-server.md) API keys stay on the server, and the app runs without any
- [0011](0011-track-products-not-installed-versions.md) Track Products, not the versions you have installed
- [0012](0012-feed-items-are-bulletins.md) Feed items are Bulletins, not Advisories
- [0013](0013-one-source-interface.md) One Source interface for per-Product queries and bulk Syncs
- [0014](0014-attribute-every-source.md) Show where every piece of data came from, and follow each Source's terms
- [0019](0019-bun-runtime-package-manager-test-runner.md) Bun as runtime, package manager and test runner (supersedes the tooling parts of 0002 and 0003)
- [0020](0020-postgres-drizzle-pglite-bun-sql.md) Postgres with Drizzle: PGlite locally and in tests, Bun.sql when hosted (supersedes 0009)
- [0021](0021-testing-strategy.md) Testing strategy: many fast unit tests, isolated DB tests, no network
- [0022](0022-security.md) Security: threat model and the rules every part follows
- [0023](0023-sync-runner-and-safe-fetch.md) The Sync runner: a guarded fetch, a lease per Source, and plain timers (refines 0013, partly supersedes 0008)
- [0024](0024-cve-list-and-osv-adapters.md) CVE List from cvelistV5 delta zips, OSV by package (OSV part superseded by 0037)
- [0025](0025-nvd-github-advisories-cisa-kev-adapters.md) NVD, GitHub Advisories and CISA KEV adapters: windows, page budgets and a faster limit with a key (refines 0013, 0023)
- [0026](0026-rebuild-advisories-from-drafts.md) Rebuild Advisories and Matches from stored records, through one Advisory draft (refines 0005 and 0007)
- [0027](0027-feed-sources-and-wordfence.md) Feed Sources and Wordfence: one Source per feed, safe XML, a large keyed download (refines 0006, 0012 and 0023)
- [0028](0028-incremental-advisory-rebuild.md) Rebuild Advisories in batches, from the records that changed (refines 0026)
- [0029](0029-public-read-api.md) The public read API: routes, filters, cursor pages and one error shape (refines 0001, 0015, 0016)
- [0030](0030-weekly-stats-route.md) Stat tiles read 12 weekly counts from one route (refines 0016, 0029)
- [0032](0032-product-names-by-slug.md) Product names by slug for the Following list (refines 0029)
- [0033](0033-typed-references.md) Each reference is an Advisory, Patch, Exploit or Other link, from the Source's own labels (refines 0016, 0026)
- [0034](0034-product-source-coverage.md) Each Product's Coverage comes from our own Source definitions (refines 0005, 0016, 0029)
- [0035](0035-catalog-load-and-kev-list-mark-merging.md) A Catalog load marks records pending; the KEV list is marked merged with its batch (refines 0028)
- [0036](0036-catalog-in-the-database-seeded-once.md) The database holds the Catalog: YAML is seeded once, imported by slug or Identifiers, and exported (refines 0004, 0017)

## Scale phase (thousands of Products, before the public MVP)

- [0017](0017-scale-catalog-lives-in-the-database.md) The Catalog lives in the database, YAML becomes an import format
- [0018](0018-scale-pull-in-bulk-and-match-locally.md) Sync everything that changed and match locally, not per Product
- [0037](0037-bulk-osv-export-and-full-wordfence-feed.md) Bulk Syncs as built: OSV from its export bucket per Catalog ecosystem, Wordfence's whole feed (builds 0018, partly supersedes 0024 and 0027)

## Admin, Suggestions and the public MVP (last)

The website pages of 0016 are built; its `/admin` and `/suggest` pages, and 0015's Admin login and Suggestions, come after the scale phase. The site opens to everyone last (0031).

- [0015](0015-one-shared-catalog-no-accounts.md) Just the Admin at first, then a public site with one shared Catalog and no accounts
- [0016](0016-website-ui.md) Website UI: a calm, dense advisory reader
- [0031](0031-open-to-the-public-last.md) Open the site to the public last, after every other decision is built (supersedes the order in 0015, 0017, 0018)
