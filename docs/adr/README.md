# Architecture decision records

One decision per file. To change a decision, add a new ADR that supersedes the old one instead of rewriting history, and mark the old one's status line. Superseded: 0009 (by 0020); partly superseded: 0001, 0002 and 0003 (by 0019), and 0008 (by 0023), the OSV part of 0024 and the Wordfence filter of 0027 (by 0037); the build order in 0015, 0017 and 0018 (by 0031); 0004's flat Categories (by 0039); the MSRC part of 0046 (by 0062); 0023's one-at-a-time Syncs (by 0064); 0051's single Admin page (by 0069); 0069's six Admin pages (by 0075); 0036's seed-once start-up (by 0073); parts of 0059's page order and 0016's font (by 0068 and 0070); 0016's look, dark theme and severity shapes and 0068's home order and header (by 0074); 0074's pager and its rejection of numbered pages (by 0079). Number 0066 was never used. Rejected by the owner: 0049's navy look and sidebar (its page order stands) and 0054 (accounts stay after launch). The order of the work is in [`../roadmap.md`](../roadmap.md).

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
- [0016](0016-website-ui.md) Website UI: a calm, dense advisory reader (look superseded in part by 0074)
- [0031](0031-open-to-the-public-last.md) Open the site to the public last, after every other decision is built (supersedes the order in 0015, 0017, 0018)
- [0063](0063-admins-can-start-a-sync-from-admin.md) Admins can start a Sync from /admin (supersedes 0008's "pages never trigger a fetch" for the Admin only, refines 0051)

## The intelligence platform (after the scale phase, before the public launch)

The plan and its order are in [`docs/roadmap.md`](../roadmap.md).

- [0038](0038-product-first-intelligence-platform.md) A product-first intelligence platform, on the stack we have (widens 0001 and 0004)
- [0039](0039-category-tree-with-four-kinds.md) Categories form a shallow tree, and each has one of four kinds (supersedes 0004's flat Categories)
- [0040](0040-navigation-taxonomy.md) The navigation taxonomy: the brief's sections on top, the requested groups mapped into them
- [0041](0041-advisory-filter-categories.md) Advisory-filter Categories use a closed, typed filter, compiled by our own query builder (refines 0039)
- [0042](0042-category-feeds-and-news.md) Categories own feeds too; news stays a Bulletin with a headline, link and short excerpt (refines 0012, 0027)
- [0043](0043-source-terms-and-permitted-use.md) Each Source records its terms: what may be stored, shown and reused (refines 0014; the site is treated as possibly commercial)
- [0044](0044-cwe-capec-epss-enrichment.md) Advisories gain weaknesses (CWE), attack patterns (CAPEC), EPSS and CISA's enrichment (extends 0007, 0026)
- [0045](0045-product-releases-lifecycle-and-fixes.md) Products gain releases and support lifecycle; fixes come from Advisory data, not guesses (extends 0011)
- [0046](0046-vendor-advisories-csaf-and-msrc.md) Vendor advisories through one CSAF adapter and an MSRC adapter (follows 0006)
- [0047](0047-fix-this-first.md) "Fix this first": ranked tiers with the reasons shown, no hidden score; zero-day only as an Admin label with proof
- [0048](0048-search-across-everything.md) One search across Products, Advisories, Categories and Bulletins, in Postgres (extends 0016, 0029)
- [0049](0049-navy-design-and-sidebar-navigation.md) (partly rejected: 0016's look and top bar stay) A navy look, a section sidebar and a product-first home page
- [0050](0050-server-rendered-head-and-sitemap.md) Search engines get a server-rendered `<head>` and a sitemap; the body stays a browser app (refines 0016)
- [0051](0051-admin-area-scope.md) The Admin area: one Admin, every editor, a review queue and an audit log (refines 0015, 0016)
- [0052](0052-threat-intelligence-reference-profiles.md) Threat actors, malware, campaigns and techniques are reference profiles with their sources (later phase)
- [0053](0053-ai-enrichment-guardrails.md) (deferred) AI may suggest, never decide: labelled, traceable and reviewed
- [0054](0054-optional-accounts-and-alerts.md) (rejected for now: accounts after launch) Optional accounts for alerts, with no-signup Following kept as the default
- [0055](0055-launch-readiness-operations.md) Before launch: backups, monitoring, shared rate limits and a launch checklist (details 0031)

## Website UI architecture

- [0056](0056-one-shared-ui-layer-and-tokens.md) One shared UI layer: tokens, primitives and domain components, each defined once (refines 0016)
- [0057](0057-site-header-footer-search-and-filters.md) One header with a phone menu, one footer with real freshness, one search and filter model (refines 0016, 0040, 0048)
- [0058](0058-page-states-responsive-and-accessibility-rules.md) Every page shares one set of states and one set of responsive and accessibility rules (refines 0016)
- [0059](0059-page-layouts.md) What each page shows, in what order, built from the shared components (refines 0016, takes 0049's page order)

## Vendors and the Catalog's size

- [0060](0060-vendors.md) Vendors are curated records that own Products (extends 0004, 0036)
- [0061](0061-catalog-growth.md) Grow the Catalog to thousands of Products, by domain, each with real Identifiers (builds on 0036, 0060)
- [0062](0062-msrc-matches-by-cpe-and-vendor-scoped-coverage.md) MSRC matches by the CPEs its CVRF carries; vendor Sources cover only their own Products (supersedes part of 0046, refines 0034)
- [0064](0064-sync-runs-sources-concurrently.md) `runSources` syncs Sources concurrently, never two on one host (supersedes part of 0023)
- [0065](0065-sitemap-lists-vendors-and-threat-profiles.md) The sitemap also lists Vendors and threat profiles (extends 0050)
- [0067](0067-public-suggestions.md) `/suggest` takes Products, Identifiers, feeds and corrections; nothing kept about the sender; accepted through the Catalog editor (widens 0015, 0016)

## The website after the UI review

- [0068](0068-home-order-plex-and-plain-words.md) Home page order, IBM Plex, plain words on screen, and the Zero-Day rule stated (supersedes part of 0059 and 0016's font; superseded in part by 0074)
- [0069](0069-admin-pages-needs-attention-and-undo.md) Admin pages, Needs attention first, and confirm or undo on every action (changes 0051's single page)
- [0070](0070-advisory-answer-first-exploited-and-this-week.md) The Advisory page answers first; Exploited, This week and Fix this first get pages; lists show count, sort and fix (supersedes part of 0059, extends 0068)
- [0071](0071-ecosystems-status-page-and-atom-feeds.md) Package ecosystem pages, `/status` as the public list of Sources (moved from `/about`), and Atom feeds per Product, Vendor and for exploited Advisories

## Running the site

- [0072](0072-logging-and-error-reporting.md) One redacting logger, request ids, optional error reporting to a Sentry-compatible DSN, browser errors to `/api/client-errors`, and the quarterly restore reminder (extends 0022, 0055)
- [0073](0073-start-up-loads-new-catalog-entries.md) Every start loads the catalog entries the database lacks, never changing held rows (supersedes part of 0036)

## The redesign

- [0074](0074-redesign-navy-hero-one-accent-severity-squares.md) Navy header and page hero over a light body, one accent, severity squares, a left filter panel and tables (supersedes part of 0016 and 0068)
- [0075](0075-admin-tabs-resolve-and-dismiss.md) Nine Admin tabs, and resolve or dismiss for merge conflicts and skips (changes part of 0069)
- [0076](0076-host-on-hetzner-behind-cloudflare.md) Host on one Hetzner server behind Cloudflare: Registrar, DNS, Tunnel, Access on the Admin, R2 backups (decides 0055's hosting)
- [0077](0077-privacy-notice-terms-and-uk-gdpr.md) Privacy notice, terms of use and UK GDPR before launch: no cookie banner, contact alias, ICO fee, processor agreements (adds to 0055)
- [0078](0078-filters-keep-their-place-and-pick-several.md) Filters keep the page in place, pick several Sources or publishers, show only choices with items, and a group Category lists its sub-Categories
- [0079](0079-numbered-pages-in-the-url-and-show-more.md) Numbered pages in the URL, about 25 rows a page, offset paging in the API, and one Read more and Show all toggle (supersedes part of 0074)
- [0080](0080-plain-header-search-toasts-and-legal-pages.md) A plain header search field, toasts, no public Admin hints, ICO-ordered privacy notice with PRIVACY_CONTACT_EMAIL, rewritten terms, the NVD notice once on /about (supersedes the ⌘K palette and part of 0077)
