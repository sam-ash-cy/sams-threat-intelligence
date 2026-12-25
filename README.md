# Sam's Threat Intelligence

A lightweight, modular threat intelligence dashboard. It pulls the newest vulnerability information for the technologies you care about (PHP, WordPress and thousands more) from public APIs and feeds, and shows it grouped by category.

Status: **testing phase, Wave 4 done.** Real Sources (CVE List, OSV, NVD, GitHub Advisories, CISA KEV, Wordfence, EPSS, feeds) sync on a schedule, Advisories are merged and matched, and the website reads them through the public read API. It runs locally for the Admin only; the site opens to the public last (ADR-0031).

## Quick start

You need [Bun](https://bun.com) 1.5 (the exact version is in `package.json` → `packageManager`). Nothing else: the database is PGlite, Postgres running inside Bun.

```sh
bun run setup     # install dependencies, create ./data/pglite, seed every file in catalog/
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

**Without Docker (fastest while coding).** `bun run dev` seeds the catalog files into an empty PGlite database and serves on http://localhost:3000, restarting whenever you save a file. It serves the website from `apps/web/dist`, so run `bun run web:build` once first; or, while working on the website, run `bun run web:dev` beside it and open http://localhost:5173 for live reload.

What you will see: the website (ADR-0016) with Latest, Categories, Products, Advisories, Following and About, reading the public API under `/api` (ADR-0029), and `/health`. Advisories appear once Sources have synced.

Optional: copy `.env.example` to `.env` (Bun reads it automatically). Every key is optional.

## Commands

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
| `bun run catalog:seed-taxonomy` | Load the navigation taxonomy, `catalog/taxonomy.yaml` (ADR-0040), into the database; safe to repeat          |
| `bun run catalog:export [file]` | Write the Catalog in the database to a catalog YAML file (default `catalog/export.yaml`)                     |
| `bun run sync [sourceId]`       | Sync all Sources now, one, or `'feed:*'`. With PGlite, stop `bun run dev` first                              |
| `bun run rebuild-advisories`    | Merge stored Source Records into Advisories and match them to Products (ADR-0026)                            |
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
    src/start-server.ts             entry point: reads settings, opens the database, listens, starts the Sync schedule
    src/create-app.ts               every URL the server answers (/api/..., /health, /health/sync, the website), the security headers and error answers
    src/check-sync-health.ts        /health/sync's alert rule (ADR-0055): a Source failing over a day, or the newest Sync twice its interval old
    src/logging/log-requests.ts     one log line per request with its id, route, status and duration; requestLog(c) for route code (ADR-0072)
    src/logging/send-errors-to-dsn.ts  sends error log entries to a Sentry-compatible DSN, capped and never in the way of a request
    src/api/create-api-routes.ts    the public read API (ADR-0029): validates each query, encodes each response, sets cache headers
    src/feeds/create-feed-routes.ts  /feeds/...atom (ADR-0071): Atom feeds per Product, per Vendor, per package ecosystem and of newly exploited Advisories, rate-limited per IP
    src/feeds/render-atom-feed.ts   writes one Atom feed with escaped text and dates
    src/api/api-error-response.ts   the one JSON error answer of the API, with no-store
    src/api/limit-requests-per-ip.ts  per-IP rate limit on /api and pages: a one-minute window per client IP, counted in Postgres
    src/api/share-recent-results.ts   shares one result between identical requests for a minute (Fix this first)
    src/api/create-suggestion-routes.ts  POST /api/suggestions (ADR-0067): a Visitor's Suggestion, JSON only, small, rate-limited, with a spam trap and a capped queue
    src/api/create-client-error-routes.ts  POST /api/client-errors (ADR-0072): a browser error, zod-checked, 8 KB at most, rate-limited, logged at error
    src/admin/create-admin-routes.ts  /api/admin (ADR-0022, ADR-0051): login (locked after five wrong passwords in 15 minutes), session, logout, and the Admin-only guard (session cookie, CSRF token, cross-site check) every later Admin route sits behind
    src/admin/add-admin-review-routes.ts  Admin-only review queue (possible Matches and undoing a decision, merge conflicts and skips to resolve or dismiss, zero-day labels), Sources with failing-since, terms and "Sync now" (rate-limited), and the audit log (ADR-0051, ADR-0063)
    src/admin/add-admin-catalog-routes.ts  Admin-only Catalog editor: one Product or Category as catalog YAML, saved by the catalog:load importer, a filter preview count, and delete (ADR-0051)
    src/admin/add-admin-threat-routes.ts  Admin-only threat profile work: `assessed` relations with a reason, and the review queue of ATT&CK ID mentions to confirm or reject (ADR-0052)
    src/admin/check-admin-password.ts the password against ADMIN_PASSWORD_HASH (argon2id); refuses all, as slowly, when none is set
    src/admin/print-admin-password-hash.ts  `bun run admin:hash-password`: reads the password from stdin, prints the escaped .env line
    src/read-catalog-overview.ts    database query: each Category with its Products
    src/serve-website.ts            serves the built website: its files, and index.html with the page's own <head> for every page path
    src/seo/read-page-head.ts       each page path's <head> facts (title, description, canonical, noindex, JSON-LD) from the database (ADR-0050)
    src/seo/render-page-head.ts     turns those facts into escaped <head> tags and puts them into index.html; the launch switch's settings
    src/seo/add-search-engine-routes.ts  /robots.txt, the /sitemap.xml index and its paged /sitemaps/<kind>-<n>.xml (ADR-0050)
  web/                            the website, React + Vite (ADR-0016); reads only our own /api
    index.html, vite.config.ts      the page shell and the build (`bun run web:dev`, `bun run web:build`)
    public/favicon.svg              the site's icon: three rising severity bars
    playwright.config.ts            browser tests: starts the fixture API and Vite, Chromium, UTC (`bun run web:e2e`)
    e2e/fixture-api-server.ts       a small /api with five Advisories, Products, Vendors and news, for browser tests and screenshots
    e2e/visitor-tasks.e2e.ts        the visitor tasks of docs/ui-design.md in a browser: find a CVE, is my product affected, what is new, keyboard, phone
    e2e/fixture-admin-api.ts        a fake /api/admin with state per signed-in browser, for the Admin's browser tests
    e2e/admin-tasks.e2e.ts          the Admin's tasks in a browser: what needs me, re-run a Source, decide and undo a Match, accept a Suggestion, label a zero-day, resolve a merge conflict and dismiss a skip; axe
    e2e/accessibility-checks.e2e.ts axe-core WCAG 2.2 AA checks of the main pages in light and dark
    e2e/take-screenshots.e2e.ts     full-page screenshots at 375, 768 and 1440 px, light and dark (`bun run --cwd apps/web e2e:screenshots`)
    src/main.tsx                    starts the app: TanStack Query cache, router
    public/og-image.png             the plain share image every page names in og:image and twitter:card
    src/api/report-client-errors.ts  sends uncaught browser errors and render errors to POST /api/client-errors, 10 per page load
    src/app-router.tsx              every page and its URL filters (TanStack Router), each page's code loaded on first visit, the layout and j/k keys
    src/styles.css                  the visual system (ADR-0074, ADR-0056): navy, light body and one accent; type, radius, shadow, width, breakpoint, layer and motion tokens, fonts, focus ring
    src/token-contrast.test.ts      checks the WCAG contrast of the token pairings, and that there are no gradients or dark theme
    src/api/read-api.ts             reads one /api route and checks it against the @sti/core contract (zod)
    src/api/api-queries.ts          one TanStack Query hook per API route, cursor paging for lists
    src/api/admin-session-requests.ts  /api/admin calls: read the session, sign in, sign out, with the CSRF header on writes
    src/api/admin-review-requests.ts   /api/admin calls for the review queue (bulk reject, resolve and dismiss included), Sources, "Sync now" and the audit log
    src/api/admin-catalog-requests.ts  /api/admin calls for the Catalog editor: open an entry, preview its filters, save it
    src/api/admin-threat-requests.ts   /api/admin calls for assessed threat relations and threat profile mentions
    src/api/admin-query-keys.ts     the TanStack Query keys of the Admin's lists, shared by the pages and Needs attention
    src/api/suggestion-requests.ts     POST /api/suggestions: sends a Visitor's Suggestion
    src/api/top-level-categories.ts the sections, or parentless Categories until sections exist, for the menu and /categories
    src/filters/advisory-filters.ts the list filters kept in the URL, and the /api/advisories query they make
    src/following/following-store.ts  the Products and Vendors a Visitor Follows, in localStorage; export and import
    src/pages/latest-page.tsx       / : what the site is and the search box, the latest Advisories with filters, then Fix this first (ADR-0068)
    src/pages/latest-overview.tsx   the home page's line, this week's numbers and search; under the list, Fix this first, categories and today's official news (ADR-0068, ADR-0042)
    src/pages/products-page.tsx     /products: every tracked Product as a table (Vendor, Category, Advisories by severity, Follow), with name filter, side panel and order in the URL
    src/pages/vendors-page.tsx      /vendors: every Vendor as a tile with its Product count and Advisories by severity, with name filter and side panel in the URL
    src/pages/news-page.tsx         /news: every Bulletin, newest first, searched by title and filtered by kind of publisher in the URL; ?published= keeps a window
    src/pages/exploited-page.tsx    /exploited: every Advisory in CISA KEV, newest added first, with zero-day marks (ADR-0070)
    src/pages/this-week-page.tsx    /this-week: the last 7 days as three short lists, each linking to its full list (ADR-0070)
    src/pages/fix-first-page.tsx    /fix-first: the whole Fix this first list with its rule in words (ADR-0047, ADR-0070)
    src/pages/ecosystems-page.tsx   /ecosystems: each package ecosystem (npm, PyPI, ...) with its language, package count, Advisories by severity and newest, searchable
    src/pages/ecosystem-page.tsx    /ecosystems/:name: its packages with their Advisories by severity and newest, a feed, and its Advisories (or one package's) with the usual filters
    src/pages/ecosystem-languages.ts  the language each OSV ecosystem is for, shown beside its name
    src/pages/ecosystems-page.test.tsx  tests of /ecosystems and /ecosystems/:name
    src/pages/status-page.tsx       /status: every Source grouped by data, with health (the /health/sync rule), last Sync and terms; never error text (ADR-0071)
    src/pages/products-and-vendors-pages.test.tsx  tests of /products, /vendors, /news and the name filter helpers
    src/pages/exploited-week-fix-first-pages.test.tsx  tests of /exploited, /this-week, /fix-first and the /news window
    src/pages/admin-page.tsx        /admin and its nine tabs: the Admin sign-in, then the hero with what waits, the tabs, and each tab's sections (ADR-0069, ADR-0075)
    src/pages/admin-needs-attention.tsx  /admin: counts of what waits for the Admin, each a link to its queue, shared with the Admin hero
    src/pages/admin-action-notice.tsx  the success or problem line after an Admin action, with Undo where the API allows it
    src/pages/admin-review-sections.tsx  the Admin area's review queue, decided Matches with Undo, Sources with "Sync now" and their terms review, and audit log
    src/pages/admin-zero-day-labels.tsx  the Admin area's zero-day labels: set one with its https proof, list and remove them
    src/pages/admin-merge-conflicts-and-skips.tsx  merge conflicts and what Syncs skipped, each to resolve or dismiss
    src/pages/admin-catalog-editor.tsx  the Admin area's Catalog editor: open a Product or Category as YAML, live filter count, save with the importer's problems shown, delete
    src/pages/admin-suggestions.tsx  the Suggestions tab: accept (opens the Catalogue tab on the Product or a new one's YAML), reject one, or reject the selected ones at once
    src/pages/suggest-page.tsx      /suggest: the Suggestion form (a new Product, or an Identifier, feed or correction for a tracked one), asking nothing personal
    src/pages/admin-threat-sections.tsx  the Admin area's threat profile mentions to review, and assessed relations to add or remove
    src/pages/advisory-feed-view.tsx  the Latest view shared by / and /following: stat tiles (Following), switch, filters, list, news
    src/pages/following-page.tsx    /following: the followed Vendors and Products to manage, export/import, their Fix this first and Advisories
    src/pages/categories-page.tsx   /categories: each section in the taxonomy file's order with its Categories as tiles, and a search in the URL
    src/pages/category-page.tsx     /categories/:slug: hero with counts and Follow all, child tiles, by kind (Product toggles, Advisories and Bulletins tabs), links, related
    src/pages/category-icon.tsx     the Lucide icons a Category may name, and only those bundled
    src/pages/describe-category-fill.ts  what a Category card and page say the Category holds, by kind
    src/pages/product-page.tsx      /products/:slug: hero with Follow, exploited, feed and counts, Fix this first, releases, feeds and identifiers, then Advisories (with charts), Fixes, Releases and news, and Data sources tabs (ADR-0059)
    src/pages/vendor-page.tsx       /vendors/:slug: hero with Follow, Security page, Website, feed and counts, Product tiles, then its Products' Advisories, Fix this first, Bulletins and Coverage tabs (ADR-0060)
    src/pages/advisory-page.tsx     /advisories/:id: summary, affected Products, vendor fixes, CWE and CAPEC, SSVC, EPSS, references, Sources, timeline, raw records
    src/pages/about-page.tsx        /about: what the site is, how matching works, coverage, who runs it and a link to /status
    src/pages/privacy-page.tsx      /privacy: the privacy notice, from docs/privacy-record.md, and the shared notice section
    src/pages/terms-page.tsx        /terms: the terms of use (ADR-0077)
    src/pages/privacy-and-terms-pages.test.tsx  the two pages give the record's facts and the contact
    src/pages/threat-profiles-page.tsx  /threat-profiles: every threat profile by name with its Advisory count, filtered by kind, Source and name or alias, with each Source's licence notice (ADR-0052)
    src/pages/threat-profile-page.tsx   /threat-profiles/:sourceId/:externalId: aliases, description, techniques, software, actors and campaigns with who states each, confirmed Advisories and Bulletins, licence notices
    src/pages/not-found-page.tsx    the page for an unknown address, Product, Category or Advisory, with search
    src/pages/search-page.tsx       /search?q=: one search across everything, grouped by type; an ID opens its record (ADR-0048)
    src/ui/site-header.tsx          the dark top bar: Advisories, Exploited, Products, Vendors, Categories, Threats, News, Following, the search field, menu below 1024 px
    src/ui/page-hero.tsx            PageHero: the navy band at the top of a page: crumbs, eyebrow, title, actions, stat tiles, artwork
    src/ui/icons.tsx                the icon set, the hero glyphs and artwork, and the site logo
    src/ui/page-title.ts            usePageTitle: names the browser tab as the server's <head> does
    src/ui/filter-by-name.ts        the name filter and first letters of /products and /vendors
    src/ui/directory-panel.tsx      the side panel of /products and /vendors (exploited, order, first letter) and "search everything" when nothing matches
    src/ui/severity-counts.tsx      SeverityCounts: how many Advisories of each severity, as small coloured squares
    src/ui/site-search-form.tsx     the search box of the header, menu, Latest, the search page and the not-found state; opens /search
    src/ui/category-card.tsx        CategoryCard: one linked tile with kind, description and real count
    src/ui/category-links.tsx       Categories as a row of links: featured, child and related
    src/ui/category-menu-list.tsx   the Category tree of the drawer: filter box, two levels, Product counts
    src/ui/navigation-drawer.tsx    the phone menu drawer: focus kept inside, Escape, focus back to its button
    src/ui/use-phone-overlay.ts     open state of the drawer and sheet: shut on a new address or a wide window
    src/ui/freshness-banner.tsx     the banner on every page when the server says data is partial or stale
    src/ui/site-shell.test.tsx      tests of the header, footer, drawer, freshness banner, filter panel, chips and sheet
    src/ui/toast.tsx                small notices at the bottom right after an action: showToast and the stack
    src/ui/site-footer.tsx          what the site is, About, status, suggest, ecosystem and threat profile links, the freshness line
    src/ui/advisory-list.tsx        Advisory and Bulletin lists: toolbar, page numbers, skeleton, empty and error states
    src/ui/advisory-table.tsx       the Advisory table: its header row and one Advisory as one row link (score, ID, title, Product, Exploited, Fix, date)
    src/ui/download-text.ts         saves text made in the browser as a file, such as Fix this first's CSV
    src/ui/copy-button.tsx          CopyButton: copies text and says "Copied" to screen readers too
    src/ui/toolbar.tsx              Toolbar: a list's count, its sort, its controls and its actions
    src/ui/pagination.tsx           Pagination: "Showing N–M of T", Previous, page numbers and Next, the page in the URL; PagedRows pages a list the page holds whole
    src/ui/pagination.test.ts       tests of the page numbers, one page of a list and going back to page 1 on a filter change
    src/ui/show-more.tsx            ShowMoreText (Read more on long text) and ShowMoreList (Show all N on a long list)
    src/ui/show-more.test.tsx       tests of Show all N: its count, aria-expanded and Show less
    src/ui/fix-first-list.tsx       Fix this first: rows in tiers with their reasons, possible Matches apart, "How this is ranked"
    src/ui/bulletin-row.tsx         one Bulletin in the same layout with its publisher label, linking to the post
    src/ui/filter-panel.tsx         FilterPanel: severity buttons with counts, published, Exploited and possible-match switches, Category, Source, Reset
    src/ui/filtered-advisory-list.tsx  an Advisory list with its left filter panel or phone sheet and active-filter chips
    src/ui/filter-sheet.tsx         the phone bottom sheet of filters, applied on "Apply"
    src/ui/filter-chip.tsx          FilterChip: an active filter that removes itself
    src/ui/severity-score.tsx       SeverityScore: severity as a coloured square with the score, named in words; the Bulletin label
    src/ui/advisory-tags.tsx        the Exploited and Fixed tags
    src/ui/source-status.tsx        a Source's health as a shape and a word
    src/ui/lifecycle-summary.tsx    a Product's latest version, supported cycles, every cycle's dates on request, and recent releases
    src/ui/product-stats.tsx        a Product's Advisories counted as two bar charts: by severity with share Exploited, and per year
    src/ui/product-fixes-list.tsx   a Product's Advisories with each Source's affected and fixed versions, Patch links and vendor fixes
    src/ui/vendor-fix-panel.tsx     VendorFixPanel: CSAF and MSRC fixes, workarounds and mitigations with product names and Source
    src/ui/external-link.tsx        safe links out: http(s) only, new tab, noopener noreferrer
    src/ui/follow-button.tsx        Follow / Unfollow, also on the `f` key
    src/ui/followed-list.tsx        the Followed Products or Vendors with unfollow buttons: chips, or a compact list past 20
    src/ui/page-tabs.tsx            tabs kept in the URL's `tab` field
    src/ui/page-states.tsx          loading, empty, error, not found, partial and outdated states (ADR-0058)
    src/ui/relative-time.tsx        "2 hr. ago", with the exact date on hover
    src/ui/move-through-rows.ts     j/k row keys, and the check that a key press is typing
    src/ui/card.tsx                    Card (default, compact, interactive, subtle) and `cardClass` for a link that is the card
    src/ui/button.tsx                  Button (primary, red, green, on-dark, light, quiet; large or small): an action, or a link when given `href`
    src/ui/icon-button.tsx             IconButton: icon only, the label is required
    src/ui/text-input.tsx              TextInput (text or password), with an invalid state
    src/ui/search-input.tsx            SearchInput: a search field with a magnifier
    src/ui/select.tsx                  Select: a native select
    src/ui/switch.tsx                  Switch: an on/off setting
    src/ui/control-style.ts            the look every form control shares
    src/ui/badge.tsx                   Badge: the layout shared by the Bulletin label and Category badges
    src/ui/page-container.tsx          the page `<main>` and its width
    src/ui/feed-link.tsx               "Feed": the Atom feed link in a Product or Vendor page header
    src/ui/page-section.tsx            a titled block of a page
    src/ui/section-heading.tsx         h2 and h3 headings inside a page
    src/ui/breadcrumbs.tsx             "Categories / CMS / WordPress" with typed links
    src/ui/shared-components.test.tsx  tests of the shared components: names, states, element used
    src/test/                       website test helpers: a DOM per test file, the app with a fake /api, contract-typed responses

packages/
  core/                           @sti/core: the domain, no framework or database
    src/domain/                     the concepts in CONTEXT.md as types and small functions
      catalog.ts                      Vendor, Product, Category, Catalog
      identifier.ts                   Identifier kinds, how sure a Match is, lookup keys
      advisory.ts                     Advisory, Alias (CVE/GHSA ids), Severity, Match, Bulletin
      source.ts                       Source Routes, Source Records, Coverage
      slug.ts                         turns a name into a URL-safe slug
    src/matching/match-advisory-to-products.ts  matches an Advisory to the Catalog's Products by Identifier, in three tiers
    src/matching/cpe-prefix-covers.ts  whether a Catalog CPE prefix covers a CPE, version-agnostic
    src/matching/wordpress-slugs-from-references.ts  WordPress plugin and theme slugs named by a CVE record's reference links
    src/merge/advisory-draft.ts       the Advisory draft every Source's reader returns, and its check (ADR-0026)
    src/merge/latest-kev-catalog.ts   the CVEs the latest stored CISA KEV catalog list names: the only ones Exploited
    src/merge/group-drafts-by-alias.ts  groups Advisory drafts that share an Alias, transitively: each group is one Advisory
    src/merge/merge-advisory-drafts.ts  merges each group of drafts into one Advisory, the same whatever the order
    src/merge/advisory-reference.ts   a reference's type (Advisory, Patch, Exploit, Other) from Source labels, merged per URL (ADR-0033)
    src/merge/describe-stated-versions.ts  one Source's stored versions in words: affected ranges and the versions it says fix them (ADR-0045)
    src/site/page-titles.ts           the site name and the fixed pages' titles, shared by the server's <head> and the browser tab (ADR-0068)
    src/site/site-contact.ts          the site's domain, set at launch, and the privacy@ contact built from it (ADR-0077)
    src/ranking/rank-fix-first.ts     Fix this first's tiers, order and reasons ("Fixed in … (OSV)"), method fix-first-1 (ADR-0047)
    src/api/                        the public read API's contract, as zod schemas shared with the website (ADR-0029)
      api-fields.ts                   fields every area shares: ISO dates, slugs, comma lists, page size, attribution
      api-error.ts                    the one JSON error shape
      suggestion-api.ts               the Suggestion form's body and answer, and the Admin's Suggestion list and decision
      client-error-api.ts             the browser error report body for POST /api/client-errors
      admin-review-api.ts             the Admin review queue (Matches, merge conflicts, skips, zero-day labels), Sources with terms, "Sync now" answer and audit log
      admin-catalog-api.ts            the Catalog editor's entry YAML, edit body (64 KiB at most), save, filter-preview and delete answers
      admin-threat-review-api.ts      the Admin's assessed threat relations and threat profile mention review: bodies and answers
      admin-session-api.ts            the Admin login body, the session answer with its CSRF token, the CSRF header name
      page-cursor.ts                  the cursor of a newest-first or highest-score-first list
      advisory-api.ts                 the Advisory list query and rows, the Advisory page, its raw records
      advisory-csv.ts                 Advisory and Fix this first rows as CSV, cells that start a formula defused, the row cap
      bulletin-api.ts                 the Bulletin list query and rows
      fix-first-api.ts                the Fix this first query (a products or filter Category, Products, Vendors or the whole Catalog) and ranked rows
      catalog-api.ts                  the Category list and page, Products by slug, the Product page with its Coverage, the Vendor list and page with its Coverage
      search-api.ts                   the search across everything: an ID match, the filter in words, and up to 5 results per type (ADR-0048)
      source-api.ts                   every Source's attribution and health
      stats-api.ts                    the stat tiles' 12 weekly counts
      threat-profile-api.ts           the threat profile list and page: aliases, relations and who states them (ADR-0052)
      ecosystem-api.ts                the package ecosystem list with counts by severity (/api/ecosystems) and one ecosystem's packages (/api/ecosystems/:name/packages)
    src/category/
      advisory-filter.ts              an advisory-filter Category's closed filter schema, and its rule in words (ADR-0041)
      parse-search-query.ts           a search's words and its field filters (`kev:true cwe:89 epss>0.5`) as that same filter (ADR-0048)
    src/domain/threat-profile.ts    threat profile kinds and relation claims; upstream descriptions to plain text (ADR-0052)
    src/catalog/
      catalog-file-schema.ts          the allowed shape of a catalog YAML file
      validate-catalog.ts             checks a catalog file and explains each mistake
      check-category-rules.ts         the Category tree's depth and cycle check, and what counts as content for `active`
      catalog-to-file.ts              a Catalog in catalog-file shape, for export and tests
      vendors-named-in-affected.ts    the CPE and CVE vendor names in an Advisory's affected list, for `catalog:gaps`
    src/config/
      load-env.ts                     reads and checks settings from environment variables
      secret.ts                       wraps a password or key so it is never printed
    src/logging/
      create-logger.ts                the logger (ADR-0072): levels, JSON or readable lines, child loggers, redaction of secrets, emails and IPs
      create-logger-from-env.ts       the logger from LOG_LEVEL and NODE_ENV
    src/security/
      check-public-url.ts             rejects URLs that point at private or local machines
      is-public-ip-address.ts         refuses private, loopback, link-local and metadata IP addresses
    src/sources/                    the Source interface and the fetch layer every adapter uses (ADR-0013, ADR-0023)
      source.ts                       Source, its cursor, attribution and key header; checkSourceDefinition
      source-terms.ts                 SourceTerms: what each Source lets us store, show and reuse (ADR-0043); the feed default; the news excerpt shown
      sources-covering-product.ts     which Sources can report on a Product, from each Source's `matchesOn` (ADR-0034)
      summarize-source-freshness.ts   current, partial, stale or unknown, from each Source's health and interval (ADR-0057)
      fetch-with-ssrf-guard.ts        fetches with SSRF checks on every redirect, a timeout and a size limit
      conditional-fetch.ts            adds rate limits, retries, Retry-After, ETag/Last-Modified and the key
      source-rate-limiter.ts          keeps one Source within its requests-per-window limit
      parse-retry-after.ts            reads a Retry-After header (seconds or a date)
      source-fetch-error.ts           why a Source request failed, with a safe message
      check-source-record-draft.ts    checks a record a Source yielded before it is stored
      check-source-skip.ts            checks a skip (a day or record ID left out) before it is stored
      summarize-sync-error.ts         the short, secret-free error text stored for a failed Sync
      sync-clock.ts                   the clock and sleep the runner uses, so tests control time
      adapters/read-response-shape.ts      checks a Source's JSON against a zod schema; spots rate-limit failures
      adapters/read-source-fields.ts       reads Source dates (zone-less ones as UTC), English text and CVE IDs
      adapters/*/*-advisory-draft-reader.ts  each Advisory Source's reader: a stored record to an Advisory draft (ADR-0026)
      adapters/nvd/nvd-source.ts           NVD CVE API 2.0, in last-modified windows of at most 120 days
      adapters/github-advisories/github-advisories-source.ts  GitHub's reviewed global advisories, oldest change first
      adapters/osv/osv-upstreams.ts        OSV ID prefix to upstream database and licence; blocks non-commercial upstreams (ADR-0043)
      adapters/endoflife-date/endoflife-date-source.ts  endoflife.date: every product's release cycles, one request a day (ADR-0045)
      adapters/epss/epss-source.ts          FIRST's daily EPSS file: the latest score and percentile per CVE (ADR-0044)
      adapters/cwe-capec/cwe-capec-source.ts  MITRE's CWE and CAPEC catalogues: names, short descriptions, CAPEC's CWEs (ADR-0044)
      adapters/cisa-kev/cisa-kev-source.ts  CISA's Known Exploited Vulnerabilities catalog, one conditional request
      adapters/mitre-attack/mitre-attack-source.ts  MITRE ATT&CK Enterprise's STIX bundle: groups, software, campaigns, techniques and their relations, streamed weekly (ADR-0052)
      adapters/mitre-attack/read-json-array-items.ts  reads the items of one array in a large JSON document (a STIX bundle's `objects`), in flat memory
      adapters/misp-galaxy/misp-galaxy-source.ts  the MISP galaxy's threat-actor and tool clusters, with the ATT&CK IDs they cite, weekly (ADR-0052)
      adapters/fetch-listed-document.ts    fetches one document a provider lists (CSAF, MSRC); a missing, huge or non-JSON one is a skip, not a failure
      adapters/pick-changed-batch.ts       picks the documents changed since the cursor, oldest first, a batch per Sync
      adapters/csaf/csaf-source.ts         generic CSAF 2.0 adapter over a ROLIE feed; Siemens and CISA ICS providers (ADR-0046)
      adapters/csaf/read-csaf-document.ts  validates a CSAF document; one payload per CVE with its affected products
      adapters/csaf/package-from-purl.ts   a purl as a package Identifier with OSV's ecosystem name
      adapters/csaf/check-csaf-signature.ts  checks a document's detached OpenPGP signature against pinned keys
      adapters/csaf/csaf-signing-keys.ts   each CSAF provider's OpenPGP public key, pinned with its fingerprint
      adapters/msrc/msrc-source.ts         MSRC's CVRF months: the update list, then only re-released months (ADR-0046, ADR-0062)
      adapters/*/fixtures/                 recorded-shape responses each adapter is tested against
      adapters/                     one folder per Source adapter, each with its recorded fixtures/
        product-feeds/                RSS/Atom feeds from the Catalog, Products' and Categories', stored as Bulletins (ADR-0012, ADR-0027, ADR-0042)
          product-feed-source.ts        one Source per Catalog feed: fetch, parse, one record per item; named and termed by the Catalog
          parse-feed-xml.ts             RSS 2.0, RSS 1.0 and Atom to plain-text items; refuses DOCTYPEs, caps sizes
          html-to-plain-text.ts         reduces feed HTML to plain text (no tags, scripts or styles)
          find-aliases-in-text.ts       the CVE, GHSA and PKSA IDs written in a post
          news-link-key.ts              a post's link without tracking or fragment, so one item from two feeds shows once
          title-with-post-id.ts         puts an advisory ID from the link in front of a generic title, so look-alike posts read apart
          feed-bulletin-payload.ts      the shape of a feed item's Source Record
        wordfence/                    Wordfence Intelligence v3, needs WORDFENCE_API_KEY (ADR-0010, ADR-0027, ADR-0037)
          wordfence-source.ts           streams the production feed and keeps every record in it
          read-json-object-entries.ts   reads one large JSON object record by record, in flat memory
        cve-list/                     the CVE List, every changed CVE (ADR-0024)
          cve-list-source.ts            reads cvelistV5 delta zips and the CVE Services API; records gaps
          cve-record-schema.ts          the shape of a CVE record and of cvelistV5's delta.json
          read-zip-entries.ts           reads a downloaded zip safely, refusing zip bombs
          build-zip-for-tests.ts        makes small, sometimes broken, zips for tests
        osv/                          OSV, in bulk for each Catalog ecosystem (ADR-0037)
          osv-source.ts                 reads each ecosystem's modified_id.csv, then changed records or all.zip
          read-text-lines.ts            reads a streamed text body line by line, with a line-length cap
  db/                             @sti/db: the database
    src/schema.ts                   every table; edit it, then `bun run db:generate`
    migrations/                     generated SQL that creates the tables (never hand-edited; `--custom` ones say what drizzle-kit cannot)
    src/open-db.ts                  connects to PGlite or a Postgres server
    src/claim-pglite-data-dir.ts    stops two processes opening the same PGlite folder
    src/jsonb-column.ts             a JSONB column that stores the same value on PGlite and Bun.sql
    src/jsonb-parameters-cast-through-text.test.ts  every JSON parameter in SQL is cast to jsonb through text, as Bun.sql needs
    src/split-into-batches.ts       slices long ID and row lists to stay under Postgres's bind-parameter limit
    src/admin/admin-audit-store.ts    the Admin audit log (admin_audit): record a write, add its outcome, read the latest, and when a restore test last passed
    src/admin/match-decisions-store.ts  the review queue's possible Matches, the Admin's decisions on them (match_decisions) and undoing one, and the matcher applying them
    src/admin/admin-session-store.ts  Admin sessions by the hash of their ID: save, use while live (idle and absolute expiry), delete
    src/rate-limits/rate-limit-store.ts  fixed-window counters every server instance shares (rate_limits, ADR-0055): count a hit, take one back, clear, delete ended
    src/admin/catalog-editor-store.ts  the Catalog editor: one entry as catalog YAML, a save through loadCatalog with its audit row, the filter preview count, deleting an entry (a Category only once empty)
    src/admin/zero-day-labels-store.ts  zero-day labels (zero_day_labels) by display ID: set with proof, remove, read; each write audited
    src/admin/suggestions-store.ts  Visitor Suggestions (suggestions, ADR-0067): save (a tracked Product is linked instead, the queue is capped), read the waiting ones, accept or reject with an audit row (one or many), delete decided ones after 180 days
    src/admin/read-merge-conflicts-and-skips.ts  the review queue's merge conflicts and every Source's skips, read-only
    src/catalog/read-catalog-file.ts      reads a catalog YAML file from disk
    src/catalog/load-catalog-into-db.ts   imports a Catalog into the database, Products found by slug or Identifiers (safe to repeat), or only its entries the database lacks
    src/catalog/read-catalog-files-in-load-order.ts  every file in catalog/, each after the files it needs
    src/catalog/load-catalog-domain-files.db.test.ts  every file in catalog/ loads, with no duplicates (ADR-0061)
    src/catalog/read-catalog-from-db.ts   reads the whole Catalog back from the database, and whether it is empty
    src/catalog/find-catalog-gaps.ts      recent CVEs from known Vendors that matched none of their Products (`catalog:gaps`)
    src/catalog/format-catalog-yaml.ts    writes a Catalog as catalog YAML, for `catalog:export`
    src/category-tree-migration.db.test.ts  migration 0010 from an empty database and from 0009
    src/sync/sync-state-store.ts          each Source's cursor, health and Sync lease
    src/sync/store-source-records.ts      saves raw Source Records (safe to repeat)
    src/sync/store-epss-scores.ts         keeps the latest EPSS score of each CVE
    src/sync/store-lifecycles-from-records.ts  rebuilds lifecycles and releases for Products with an endoflife-date Identifier
    src/sync/store-weakness-catalog.ts    keeps MITRE's CWE and CAPEC entries (cwe_entries, capec_entries)
    src/sync/record-source-skips.ts       saves and reads what a Sync left out (source_skips)
    src/sync/delete-unseen-source-records.ts  after a whole-dataset read, deletes the records upstream removed (ATT&CK, MISP)
    src/threats/rebuild-threat-profiles.ts  rebuilds ATT&CK and MISP threat profiles, aliases and reported relations from their records (ADR-0052)
    src/threats/read-threat-profiles.ts   the threat profile list and one profile with its relations (/api/threat-profiles)
    src/threats/assessed-threat-relations-store.ts  the Admin's `assessed` threat relations: read, save with a reason, remove, each audited
    src/threats/threat-profile-links-store.ts  Advisories and Bulletins that mention a profile's ATT&CK ID: the review queue, the Admin's decisions (threat_profile_links), confirmed links
    src/sync/read-source-health.ts        each Source's health and failing-since, for /api/sources and /admin
    src/sync/read-catalog-identifiers.ts  every Catalog Identifier, for per-Product Sources
    src/advisories/rebuild-advisories.ts  merges and matches every stored record, writing only changes
    src/advisories/read-records-to-merge.ts     picks changed records and every related one, and reads them
    src/advisories/save-merged-advisories.ts    saves Advisories, Aliases, record links and merge conflicts
    src/advisories/save-matches.ts              saves Matches (advisory_products)
    src/advisories/read-catalog-match-index.ts  the Catalog's Identifiers, indexed for matching
    src/advisories/read-latest-kev-catalog.ts   the stored KEV catalog list, for the Exploited flag
    src/advisories/mark-records-pending.ts      the rebuild lock, and marking records to merge again
    src/advisories/read-advisory-list.ts        the latest matched Advisories, or an advisory-filter Category's, filtered, by cursor page, newest or highest score first, with field filters in `q` (/api/advisories and its CSV)
    src/advisories/read-ecosystem-list.ts       each package ecosystem in stored Advisories, with counts; one ecosystem's packages; whether one has any (/api/ecosystems, ADR-0071)
    src/advisories/compile-advisory-filter.ts   the one place an Advisory filter becomes SQL, with bound values (ADR-0041)
    src/advisories/read-fix-first-list.ts       Fix this first, ranked in SQL by the same tiers (/api/fix-first)
    src/advisories/read-advisory-page.ts        one Advisory by any Alias, every Source's scores and links; its raw records
    src/bulletins/read-bulletin-list.ts         the latest Bulletins by Product, Category, Advisory (by Alias) or Breaking, one per link, by cursor page
    src/stats/read-weekly-stats.ts              12 weekly counts for the stat tiles (/api/stats)
    src/catalog/read-catalog-pages.ts           the Category list and page, Products by slug, the Product page with its counts, the Vendor list and page
    src/catalog/read-product-fixes.ts           a Product's Advisories with each Source's stated versions and Patch links (/api/products/:slug/fixes)
    src/seo/read-page-head-facts.ts             a Product's, Vendor's, Category's (with its SEO fields) or Advisory's facts for its <head>, and which Categories have content
    src/seo/read-sitemap-urls.ts                each sitemap kind's URLs by page of 50,000, with lastmod
    src/catalog/search-everything.ts            /api/search: an Advisory by Alias, ranked and filtered Advisories, Products, Vendors, Categories, Bulletins, threat profiles
    src/after-page-cursor.ts                    the condition for rows after a cursor, on the date or the score
    src/sync/read-catalog-feeds.ts        every Catalog feed: the Product that lists it, or once for the Categories that own it
    src/sync/read-catalog-watch-all.ts    the kinds any Category watches in full (`watch-all`)
    src/sync/store-bulletins-from-feed-records.ts  rebuilds a feed's Bulletins from its Source Records, for the feed's current owner
    src/cli/                        the `db:migrate`, `catalog:load`, `catalog:export` and `catalog:gaps` commands
    src/test-database.ts            createTestDb(): a fresh empty database for one test file
  sync/                           @sti/sync: runs Syncs (ADR-0008, ADR-0023)
    src/create-sync-runner.ts       runs one Source's Sync, or many where one failing never stops the rest
    src/start-sync-schedule.ts      each Source on its own timer
    src/start-server-sync-schedule.ts  the hook apps/server calls at start-up: the schedule, and the Admin's "Sync now" on the same runner
    src/run-sync-command.ts         what `bun run sync [sourceId]` does and prints
    src/cli/sync.ts                 the `bun run sync` command
    src/registered-advisory-draft-readers.ts  each Source's Advisory draft reader and its origin
    src/create-advisory-rebuilder.ts  rebuilds Advisories after a Sync that stored something new
    src/cli/rebuild-advisories.ts   the `bun run rebuild-advisories` command
    src/find-launch-problems.ts     what still stops the launch: settings, and Sources whose terms need review (ADR-0043, ADR-0055), and the quarterly restore reminder (ADR-0072)
    src/cli/check-launch-readiness.ts  the `bun run launch:check` command
    src/registered-sources.ts       the fixed Sources that run (NVD, GitHub Advisories, CISA KEV, Wordfence, CVE List, OSV, EPSS, CWE and CAPEC, endoflife.date, CSAF, MSRC, ATT&CK, MISP galaxy)
    src/read-sources-to-run.ts      the registered Sources plus one feed Source per Catalog feed
    src/source-keys-from-env.ts     which environment variable holds each Source's key
    src/resolve-host-addresses.ts   DNS lookup for the SSRF check (the Bun/Node-specific part)
    src/sync-settings.ts            timeouts, size limits, lease length and the User-Agent
  testing/                        @sti/testing: helpers used only by tests
    src/test-data-builders.ts       aCatalog(), aProduct()... to make test data quickly
    src/capture-log-messages.ts     a logger that keeps each message, for tests that check what was logged
    src/block-network.ts            makes any real internet request in a test fail at once
    src/test-preload.ts             turns the network block on before every test file
    src/fake-source-network.ts      a fake fetch answering from recorded responses, and fake DNS
    src/example-source/             a made-up Source, its draft reader and fixtures, to test the whole pipeline
    src/advisory-draft-builder.ts   aDraft("nvd")... to make Advisory drafts quickly
    src/advisory-fixtures/          trimmed CVE List, NVD, GitHub, OSV and KEV records, read by the real readers
    src/sync-source-with-fakes.ts   runs one adapter through the real fetch layer with a fake network and clock
    src/run-source-with-fake-network.ts  runs one adapter through the real fetch layer and a fake network

catalog/starter.yaml              the starting Vendors, Categories and Products, for testing
catalog/taxonomy.yaml             the navigation tree: 29 sections, the requested groups (ADR-0040) and the filter Categories (ADR-0041)
catalog/vendors.yaml              the Vendors of the domain files (ADR-0061)
catalog/languages-and-runtimes.yaml, operating-systems.yaml, databases-and-data.yaml,
  web-servers-and-proxies.yaml, browsers-and-desktop.yaml, network-and-infrastructure.yaml,
  cloud-and-containers.yaml, security-products.yaml, iot-and-industrial.yaml,
  frameworks-and-libraries.yaml, packages-by-ecosystem.yaml, cms-and-web-apps.yaml
                                    the Products by domain, loaded with `catalog:load-all`
scripts/merge-coverage.ts         combines test coverage from CI shards and checks the minimum
scripts/back-up-database.sh       `bun run db:back-up`: a pg_dump of the Docker site's database, keeping 30 days
scripts/test-backup-restore.sh    `bun run db:test-restore`: restores a dump into a fresh database and compares it, then records the pass (CI runs it)
docs/adr/                         architecture decisions and why they were made
docs/roadmap.md                   the order of the remaining work, phase by phase, with the ADRs each step builds
docs/operations.md                backups and restore, monitoring, shared rate limits, the proxy header (ADR-0055)
docs/launch-checklist.md          every owner step before the public launch, each with its command or setting: hosting, terms, secrets, backups, privacy (ADR-0055, ADR-0043, ADR-0076, ADR-0077)
docs/privacy-record.md            what personal data the site handles, why, for how long and who processes it (ADR-0077)
docs/ui/component-catalog.md        every shared UI component: purpose, variants, where used
docs/ui-design.md                   the website's design direction, tokens, severity scale, planned pages and nav slots, and the visitor-task walkthrough
docs/research/                    research notes: the requested categories and brief, data sources, competitors, and the brief against the plan
Dockerfile, compose.yaml          run the site and Postgres in Docker, restarted after a crash or reboot
.github/workflows/                CI (tests, Docker site), CodeQL, secret and dependency scans
```

## Merging and matching: what an adapter provides

The merge never reads raw payloads. A Source whose records are vulnerabilities also exports an `AdvisoryDraftReader` (`packages/core/src/merge/advisory-draft.ts`): `{ sourceId, origin, read(record) }`, where `read` turns one stored payload into an `AdvisoryDraft` (aliases, title, description, CVSS scores, dates, KEV date, affected Identifiers with versions as published, reference links typed with `referenceTypeFromTags`), or `null` for a withdrawn or rejected record. Add it to `registeredAdvisoryDraftReaders()` in `@sti/sync`. The KEV adapter's catalog list record (`kev-catalog-cve-list`) is not an Advisory record: the rebuild reads it separately, and a CVE is Exploited only while that list names it. ADR-0026 lists every field and the merge and match rules; each adapter's reader sits beside it as `<adapter>-advisory-draft-reader.ts`.

## Where to start reading

- [`CONTEXT.md`](CONTEXT.md): the words this project uses, and what each one means.
- [`docs/adr/`](docs/adr/): the architecture decisions and the reasons for them. Start with 0019 to 0022 for the tooling, database, testing and security foundations.
- [`docs/roadmap.md`](docs/roadmap.md): what is done, what comes next and what waits for a decision.
- [`docs/research/`](docs/research/): research behind future decisions, including a code-level review of the website's UI (`ui-architecture-review.md`), such as which Sources can fill each requested Category and how the owner's brief fits the ADRs. Research only; ADRs decide.
- [`SECURITY.md`](SECURITY.md): how to report a vulnerability.

## Roadmap

The site opens to the public last, once every other decision is built (ADR-0031).

1. **Testing phase:** just the Admin, locally, with the handful of Products in `catalog/starter.yaml`. ADRs 0001 to 0014, 0019 to 0030 and 0033.
   - **Waves 1 to 4 (done):** foundations, the Sync runner, the real Sources, merging and matching, the public read API, the website and its stat tiles.
   - **Done:** each Product's Source coverage, Product names on Following, the website split per page, and known bugs.
   - **Next:** S9a, the Catalog in the database (ADR-0017); then S9b, Sources sync in bulk (ADR-0018); then the Admin login, `/admin` and `/suggest`; the public MVP last (ADR-0031).
2. **Scale phase:** thousands of Products. The Catalog moves into the database (ADR-0017), then Sources sync in bulk and match locally (ADR-0018).
3. **Admin and Suggestions:** the Admin login, `/admin` and `/suggest` (ADRs 0015, 0016, 0022), writing to the Catalog in the database.
4. **Public MVP, last:** hosting, shared rate-limit counts, the trusted proxy header, and the site opens to everyone with no accounts (ADR-0015).
