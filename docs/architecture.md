# Architecture

## How data flows

```text
 Sources (CVE List, NVD, OSV, GitHub, KEV, EPSS, CSAF, MSRC, feeds ...)
        │  fetched on a schedule, never when a page loads
        ▼
 Sync runner (@sti/sync)        guarded fetch, one lease per Source, timers
        │  raw records stored as they came
        ▼
 Postgres (@sti/db)             source_records, then Advisories and Matches
        │  rebuild: merge records by Alias, match to Products by Identifier
        ▼
 Server (apps/server, Hono)     /api, /feeds, /admin API, <head> and sitemap
        │  JSON checked against the zod contract in @sti/core
        ▼
 Website (apps/web, React)      TanStack Router and Query, one page per route
```

1. **Sources.** Each Source is one adapter in `packages/core/src/sources/adapters`
   behind one interface. It declares the hosts it may reach, its attribution, its
   terms and what it can match on. Every response is checked with zod.
2. **Sync.** The runner starts each Source on its own timer. A lease stops two
   Syncs of one Source running at once; up to four Sources run together, but never
   two small ones on the same host. NVD and GitHub Advisories run beside those four,
   since they mostly wait on their request limit. The Admin's "Sync now" keeps to the
   same limits, first in line. Fetches go through an SSRF guard with timeouts and size
   limits. Bulk Sources (OSV, Wordfence, CVE List) pull everything that changed.
3. **Store.** Raw records are kept in `source_records`, so Advisories can always
   be rebuilt from them.
4. **Rebuild.** Each Source's reader turns a record into one Advisory draft. Drafts
   that share an Alias (a CVE ID, a GHSA ID) merge into one Advisory. The matcher
   links it to Products by Identifier, in three tiers: exact, name and possible.
   Only changed records are rebuilt, in batches.
   All of them are queued again only when the merge code itself changed: the site
   keeps a hash of that code (`merge_code_state`), so a restart with the same code
   queues nothing.
5. **Enrich.** KEV marks Exploited, EPSS adds likelihood, CWE and CAPEC add
   weakness names, endoflife.date adds releases and support dates.
6. **Serve.** The Hono server answers the read API, Atom feeds and the Admin API,
   and serves the built website with a server-rendered `<head>` per page for
   search engines.
7. **Show.** The website reads only `/api`, keeps filters and page numbers in the
   URL, and keeps the Following list in the visitor's browser.

The Catalog (Vendors, Categories, Products and their Identifiers) lives in the
database. The YAML files in `catalog/` are for import and export; every start
loads only the entries the database does not hold yet.

## Key decisions

These are the decisions that still hold. Git history keeps the full decision
records that led to them.

**Shape**

- A web app behind our own API first; native apps may come later, on the same API.
- TypeScript everywhere, on Bun: runtime, package manager and test runner.
- One repository. `@sti/core` holds the domain and knows no framework, runtime or
  database, so the server, scripts, tests and website can all use it.
- Postgres everywhere through Drizzle: PGlite on a laptop and in tests, a Postgres
  server through `Bun.sql` when hosted.
- Hosted on one Hetzner server behind Cloudflare (Tunnel, TLS, Access on the Admin).
  The site opens to the public only after everything else is built.

**Data**

- Watch Products, not installed versions. Categories group Products into a shallow
  tree, and each Category has one kind: Products, an Advisory filter, feeds, or
  directory links. Vendors own Products.
- Prefer structured Sources (APIs, bulk exports, feeds); scrape only when nothing
  else exists.
- One Advisory per vulnerability, merged by Alias, with every raw record kept.
- Match by Identifier (package, CPE, plugin slug, repository), in tiers of
  confidence. Possible matches wait for the Admin.
- Sync on a schedule, never on page load. Only the Admin may start a Sync by hand,
  one Source at a time.
- Feed posts are Bulletins (news), never Advisories.
- Every Source records its terms: what we may store, show and reuse, and whether
  commercial use is allowed. Every piece of data shows where it came from.
- A fix is shown only when a Source states it; it is never guessed from releases.
- An Advisory's EPSS score (the highest of its CVEs) is kept in `advisory_epss`,
  refreshed when scores or Aliases change, so no list looks scores up per Advisory.
- Fix this first ranks by tiers (exploited, exploitation reported, likely, severe,
  other), with the reasons shown and no hidden score.
- Threat profiles (actors, malware, campaigns, techniques) are reference pages, each
  relation labelled with who states it.
- AI may later suggest, never decide: labelled, traceable and reviewed. Nothing
  uses AI today.

**People**

- One shared Catalog and no visitor accounts. Following is kept in the browser.
  Accounts and alerts come after the public launch.
- One Admin, behind a password login and, when hosted, Cloudflare Access. Admin
  pages are never linked or indexed. Every Admin action is confirmed or can be
  undone, and is written to the audit log. Every sign-in attempt, sign-out and
  ended session is written to the sign-in log (IP, browser, country; never the
  password), kept 180 days.
- Every Admin list is one house table with filters in the URL and number paging.
  Review queues load whole (capped on the server) and page in the browser; the
  audit and sign-in logs page on the server (offset, limit at most 100, total).
- Visitors may send Suggestions; nothing about the sender is kept, and nothing is
  published without the Admin.
- Store as little personal data as possible; the site meets UK GDPR with a privacy
  notice and terms of use (see [privacy-record.md](privacy-record.md)).

**Website**

- A calm, dense reader: dark navy header and page hero over a light body, one
  accent blue, no dark mode, no gradients. Severity is a coloured square with the
  CVSS score, never colour alone. IBM Plex type. Plain words on screen.
- One shared UI layer: tokens, primitives and domain components, each defined once
  (see [ui-design.md](ui-design.md) and [ui/component-catalog.md](ui/component-catalog.md)).
- Every page shares one set of states (loading, empty, error, not found) and the
  same responsive and WCAG 2.2 AA rules, down to 375 px.
- Long lists are paged by number, about 25 rows a page, with the page in the URL.
  Long text and short lists fold behind Read more or Show all.
- Only a new page scrolls to the top: a filter, sort, tab or option keeps the
  reader's place. An Admin tab is a new page that keeps the place too: the tabs
  never move, and focus goes to the new section's heading. Reset filters clears every filter and the sort, not the search.
- Filters offer only choices that can show something. Source and News publisher
  take several values (any of them matches); Category stays one choice and covers
  the Categories under it. A Category with only one Product opens that Product.
- A long option list (filter groups, a Category's Product buttons) shows its
  top 8 by count, its selected options, and "Show all N". A group of 15 or more
  gets a find box once open. Nothing past the top 8 is drawn until then.
- Fix this first takes severity, exploited and published-date filters. They narrow
  the set and never change the tier order inside it.
- The site name and logo come from `SITE_NAME` and `SITE_LOGO_PATH` first, then
  the Admin's setting, then "Threat Intel" and the built-in logo. A field set by
  env cannot be changed by the Admin.
- Feed posts with the same generic title get the advisory ID from their link in
  front, so they read apart.
- One search across everything, in Postgres; an exact ID opens its record. Every
  search box is a plain field that opens `/search?q=` on Enter; the header has one,
  and `/` focuses it. There is no search palette.
- Small toasts at the bottom right confirm actions (follow, copy, download, send,
  Admin saves) and report failed ones. They are house code, not a library.
- Visitors see no hint of the Admin: no link, text or notice row names it, and
  robots.txt does not list `/admin`.
- The privacy notice follows the ICO's order. Its contact is
  `PRIVACY_CONTACT_EMAIL`, on the site's domain, or `privacy@` the domain. The
  terms of use are under the law of England and Wales.
- The NVD notice appears on `/about` and in the terms, not on every page.
- Items are separated by space, never by middle dots.
- Search engines get a server-rendered `<head>` and a sitemap; the body stays a
  browser app.

**Operations**

- Daily backups kept 30 days off the host, a restore test each quarter, shared
  rate limits in Postgres, and `/health/sync` for the uptime monitor (see
  [operations.md](operations.md)).
- One logger that never writes secrets or personal data; optional error reporting
  to a Sentry-compatible DSN.
- Security rules every change follows are in [security.md](security.md).
