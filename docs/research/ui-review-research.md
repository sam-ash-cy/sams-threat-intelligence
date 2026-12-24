# I4 UI and site review: research and recommendations

Checked against `/Users/samash/Projects/sti-launch-checklist` at `5e597f0` (its `apps/web` matches `main` at `2326a30`). No code was changed. Findings come from reading code. The site was not run or screenshotted.

## 1. Summary

The base is good: neutral palette, dense rows, severity as shape plus word, URL filters, honest empty, error and Coverage states, cited Sources. It does not look AI-made. The problems are about finding things and reading a record:

1. An Advisory page does not answer "what do I upgrade to?" near the top, and prints version data as raw JSON.
2. Vendors and Products have no index page or nav link. Fix this first has no page. The Zero-Day section is not live.
3. Every in-app navigation sets the tab title to "Threat Intel".
4. Home puts tiles, a second search box, category links and two other lists above the main list.
5. Visible words are internal ones (Catalog, Sync, Match, Bulletins, Coverage).
6. Admin is one long page, and review items do not link to their evidence.

## 2. How respected sites present information

| Site                                                                                                                                                              | What comes first                                                                                                                                 | Lists, filters, sort                                                         | Trust cues                                            | Take                                                     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog)                                                                                          | Vendor and product, CVE, title; ransomware use, date added, due date, action, vendor links                                                       | Keyword, date-added window, vendor; sort by added, due, vendor; result count | CSV, JSON, schema, licence; one stated inclusion rule | Result count, export, one sentence saying what is listed |
| [CISA advisories](https://www.cisa.gov/news-events/cybersecurity-advisories), [one advisory](https://www.cisa.gov/news-events/cybersecurity-advisories/aa23-347a) | List: date, type, title. Page: summary, detail, mitigations, references, version history                                                         | Type, vendor with counts, sector, year                                       | Version history                                       | Show revision history; counts beside filters             |
| [GitHub Advisory DB](https://github.com/advisories), [page](https://github.com/advisories/GHSA-jfh8-c2jp-5v3q)                                                    | Title, ID, severity, dates, **package / affected / patched table**, CVSS metrics, EPSS, references, credits                                      | `key:value` search, severity, ecosystem; newest, oldest, updated             | Reviewed vs unreviewed, named credits                 | Model for our affected/fixed table                       |
| [OSV list](https://osv.dev/list), [page](https://osv.dev/vulnerability/GHSA-jfh8-c2jp-5v3q)                                                                       | ID, source and JSON links, aliases, dates, severity                                                                                              | Ecosystem with counts; each row says fix available or not                    | Links to original record                              | "Fix available" on every row                             |
| [MSRC FAQ](https://www.microsoft.com/en-us/msrc/faqs-security-update-guide)                                                                                       | Severity, impact, CVSS, Publicly disclosed, Exploited, exploitability                                                                            | Date, product category, severity, impact; CSV                                | Vendor yes/no statements                              | Exploited as a plain yes/no                              |
| [NVD](https://nvd.nist.gov/vuln/vulnerability-detail-pages)                                                                                                       | Not verified: automated fetching blocked. It shows assigner and NVD scores ([news](https://nvd.nist.gov/general/news/Assigner-CVSS-CWE-Support)) |                                                                              |                                                       | Say who scored each CVSS                                 |
| [NCSC guidance page](https://www.ncsc.gov.uk/guidance/vulnerability-management)                                                                                   | Type label, title, intro, numbered principles                                                                                                    | (advisory list did not render)                                               | Reviewed date, version, audience                      | "Last reviewed" date on method text                      |
| [Krebs](https://krebsonsecurity.com/)                                                                                                                             | Headline, date, lead                                                                                                                             | Newest first                                                                 | Primary documents linked, allegations labelled        | Name publisher and date, link original                   |
| [Vulners](https://vulners.com/)                                                                                                                                   | Marketing hero, cards, "Book a demo"                                                                                                             |                                                                              |                                                       | Counter-example                                          |

[The Record](https://therecord.media/news/cybercrime) capture showed too little. BleepingComputer returned 403.

## 3. General guidance

**First 5 seconds**, in order: what is affected; exploited or not; fix and version; how bad; when it changed; who says so. Sysadmins read product and fixed version. SOC analysts read exploited status, dates, IDs. Developers read package, ecosystem, range.

**Tables** ([NN/g](https://www.nngroup.com/articles/data-tables/), [GOV.UK](https://design-system.service.gov.uk/components/table/), [Stanford sticky headers](https://uit.stanford.edu/accessibility/concepts/tables/sticky-headers)): readable ID first, columns by importance, numbers right-aligned, visible headers and caption, sticky header on long tables, visible filter state, result count and sort order.

**Accessibility (WCAG 2.2 AA):**

- Colour never the only signal ([1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)). Site already pairs shape and word.
- Reflow at 320 px; only tables scroll sideways ([1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)).
- Unique page titles (2.4.2), targets 24 px or more (2.5.8), focus not hidden under sticky header (2.4.11).
- On white: critical 4.41:1, high 2.46:1, medium 1.82:1. The word carries meaning, so not a clear failure, but high and medium shapes are faint. Darken in light mode; `token-contrast.test.ts` checks only critical.

**Template tells** ([supercharge.design](https://supercharge.design/blog/60-signs-of-ai-slop-in-ui-design), frontend-design skill): gradient hero, three equal cards, emoji icons, pill badges everywhere, nested cards, coloured left borders, all-caps eyebrows, `A · B · C` strings, arrows on buttons, invented numbers, vague copy, fade-ins.

## 4. Design direction

**[FD]** = frontend-design skill. **[MWG]** = modern-web-guidance skill.

**Idea [FD]:** a reference register, not a product page. IDs, version ranges, dates and Source names are the visual material. One bold element only: an **answer block** atop each Advisory. All else quiet.

**Colour.** Keep ADR-0016 greys, light and dark (navy was rejected, ADR-0049): page `#f9f9f9`/`#0b0b0b`, surface `#ffffff`/`#191919`, text `#191919`/`#efefef`, accent `#2273ce`/`#338ced`. Colour only for severity and links.

**Type.** Geist and Geist Mono now; Geist is a common default on generated sites **[FD]**. Owner decides. Recommended: IBM Plex Sans and Mono (OFL, self-hosted, clear IDs). Alternative: keep Geist. Sizes: 13 px rows, 14 px body, 20/24 px headings; prose under 80 characters **[FD]**; mono only for IDs, versions, vectors.

**Layout [FD].** Left aligned, 1 px hairlines, no shadows except menus. Group with headings and space, not a card per section.

```
CVE-id  (Copy IDs)                              Updated 12 Dec 2026
Title
┌ Severity   Critical 9.8 (CVSS 3.1, NVD)                         ┐
│ Exploited  Yes, CISA KEV since 3 Dec 2026                       │
│ Fix        Upgrade to 2.4.1 or 2.3.9 (vendor advisory)          │
└ Affects    Product A, Product B                                 ┘
Affected and fixed versions (table)
What it is / What to do / References       | Sources, Timeline
```

**Copy [FD].** Sentence case, plain verbs. Record visible-wording changes in `CONTEXT.md` or an ADR.

| Now                           | Suggested                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| Bulletins                     | News                                                                                  |
| Catalog                       | tracked products                                                                      |
| "3 Sources are behind"        | "3 data sources are late"                                                             |
| exact / name / possible Match | "matched by package or CPE" / "by vendor and product name" / "keyword only, check it" |
| Coverage                      | Data sources for this product                                                         |

**Patterns for the build [MWG]:**

- Tables: `<table>` with `caption`, `th scope`; wrapper `tabindex="0" role="region"` with label; sticky header and first column; stack below about 600 px container width (`@container`). `display: block` can drop table semantics, so test with a screen reader.
- Sorting: `<button>` in `th`, `aria-sort` on one header, one hidden `role="status"`. Sort server-side over the whole result, not the loaded page.
- Dialogs/popovers: keep Radix and `cmdk`. For new confirmations (replace `window.confirm`) use native `<dialog>` `showModal()`, `autofocus` on Cancel.
- Dark mode: `color-scheme` on `:root` is right. `ThemeToggle` reads `matchMedia` once; listen for `change` when no choice saved. `light-dark()` optional.
- Forms: visible labels, native `required`, `type="url"`/`"date"`, `:user-invalid`, focus first bad field, don't disable Submit to block validation, `spellcheck="false"` on slugs and IDs.
- Core Web Vitals: preload body font (`crossorigin`), `font-size-adjust: from-font`, keep route splitting and real-size skeletons; `content-visibility: auto` with `contain-intrinsic-size` only below the fold.
- Targets: 24 px is AA floor; MWG suggests 48 px. Use about 44 px for primary phone controls, keep rows dense.

## 5. What to show, in what order

| Page                  | Order                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                  | One line saying what the site is; search; exploited last 7 days (short); latest advisories with filters; news                                         |
| Advisory list         | Heading and count; filters; severity, ID, title, product, exploited, fix available, date                                                              |
| Advisory              | ID, title; answer block; affected/fixed table; description; vendor actions; weakness and likelihood; news; references; sources, timeline; raw records |
| Product               | Name, vendor, one line; latest version and support; top fixes; tabs; identifiers folded                                                               |
| Vendor                | Name, links; products; exploited across them; tabs                                                                                                    |
| News row              | Publisher and kind; title; product; date; external mark                                                                                               |
| Search                | Query; exact ID hit; groups with counts; "see all"                                                                                                    |
| Threat list / profile | List: name, aliases, kind, source. Page: name, aliases, source and last change; description; related; linked items; licence                           |
| Fix this first        | Scope; one-line rule; tiers; reasons                                                                                                                  |
| Zero-day              | Inclusion rule; labelled advisories newest first with proof link                                                                                      |
| About                 | What it is; who runs it, how to report errors; method; sources; reviewed date                                                                         |
| Admin                 | Needs attention; review; sources; catalog; audit                                                                                                      |

## 6. Recommendations per page

P1 = before launch, P2 = should, P3 = later. Paths under `apps/web/src`.

### Site-wide

- **P1** Set a title per in-app page. `app-router.tsx` resets all to "Threat Intel"; wording exists in `apps/server/src/seo/read-page-head.ts`.
- **P1** Nav: Advisories, Products, Vendors, News, Following, About; Threat profiles in header or drawer, not only footer. Needs `/products` and `/vendors` A to Z index pages with filter.
- **P1** Plain-word pass (table above).
- **P2** Add favicon (none in `index.html`, no `public` folder).
- **P2** Absolute dates on records and lists; exact time is hover-only now (`ui/relative-time.tsx`).
- **P2** Freshness banner only when stale; one late source stays in footer.
- **P3** Replace `·` strings with labelled fields.

### Home (`pages/latest-page.tsx`, `latest-overview.tsx`, `advisory-feed-view.tsx`)

- **P1** Visible heading saying what the site is, with real numbers. `h1` is screen-reader only.
- **P1** One search box, not two.
- **P1** Advisory list in first screen. Now: tiles, search, categories, Fix this first plus possible list, Breaking, switch, tabs, list. Keep a 5-row exploited strip; move the rest. **Changes ADR-0059 order: needs ADR and owner's yes.**
- **P2** Tiles compact and clickable, or one text line.
- **P2** "Breaking" becomes "Official and vendor news, last 24 hours".

### Advisory list (`ui/advisory-row.tsx`, `filtered-advisory-list.tsx`, `filter-sidebar.tsx`)

- **P1** Result count and "Newest first".
- **P1** "Fix available / none stated" per row (needs API field).
- **P2** Column headers on wide screens; two-line titles on phones.
- **P2** Counts beside severity filters; vendor/product filter; sort by newest, updated, EPSS.
- **P3** `/advisories` URL; CSV/JSON export.

### Advisory page (`pages/advisory-page.tsx`)

- **P1** Answer block: severity and scorer, exploited and date, zero-day statement, fix or "no fix stated", products.
- **P1** Replace `JSON.stringify(item.versions)` with table: package, affected range, fixed in, source. Keep wording as published (ADR-0011). Fixes tab already has these strings.
- **P1** Source names, not IDs ("from nvd"); `sourceName` exists in the file.
- **P2** References labelled by domain, patches first, fold after 10.
- **P2** EPSS near answer block as "Likelihood (estimate)"; hide empty news.
- **P2** Breadcrumb "Advisories / product / ID"; visible "Copy IDs".
- **P3** Zero-day date in timeline; CVSS vector in words.

### Vendor and Product (`pages/product-page.tsx`, `vendor-page.tsx`)

- **P1** Index pages (above).
- **P2** Fold identifiers under "How we match this product"; they push support status down.
- **P2** Show 5 fix-first rows, link to rest.
- **P2** Public Coverage tab shows `lastError`. Check those strings; show "late since" publicly, detail in Admin.
- **P3** Same tab names on Vendor and Product; group long product chip lists.

### News (`ui/bulletin-row.tsx`)

- **P1** Visible mark and screen-reader text on rows that leave the site.
- **P2** News page with publisher-kind filter.
- **P3** Show CVE IDs a post names, linked.

### Search (`ui/search-palette.tsx`, `pages/search-page.tsx`)

- **P1** Placeholder says "Product, Category or CVE ID"; add Vendor and words.
- **P2** Group counts; "See all matching advisories" to `/?q=`; "Searching" and "No matches" in palette.
- **P3** Clickable example queries.

### Threat profiles (`pages/threat-profiles-page.tsx`, `threat-profile-page.tsx`)

- **P2** Show and filter by aliases (name only now). Source name, not `sourceId`.
- **P2** Count and fold long relation lists.
- **P3** Paging instead of the 300 cap.

### Fix this first

- **P1** Own page `/fix-first` with Mine/Everything switch, in nav. Now only embedded.
- **P2** One-line ranking rule visible above list; keep "How this is ranked".

### Zero-Day

- **P1** `zero-day-intelligence` in `catalog/taxonomy.yaml` is an `advisory-filter` section, no filter, seeded inactive. `packages/core/src/category/advisory-filter.ts` says `zeroDay` waits for labels; labels now exist. Wire and activate, or drop it before launch. Empty state: "Labelled by hand with a vendor or CISA statement; none yet".

### About and Sources (`pages/about-page.tsx`)

- **P1** Who runs it and how to report an error (role address or issue link, no personal details); "not affiliated with listed vendors or agencies".
- **P2** Sources as compact table; terms folded.
- **P2** Update frequency and "last reviewed" date.

### Admin (`pages/admin-page.tsx`, `admin-review-sections.tsx`, `admin-catalog-editor.tsx`)

Easy for one owner: one screen of what needs action, evidence beside each decision, safe undo, no typed IDs.

- **P1** "Needs attention" block: failing/late sources, waiting matches, conflicts, terms to review, with counts and jump links. Then tabs: Review, Sources, Catalog, Audit.
- **P1** Review items link to Advisory and Product and show why matched. The API returns no reason today.
- **P1** Failing and needs-key sources first; terms folded; Sync now result beside its row.
- **P2** Batch Confirm/Reject, undo right after.
- **P2** "Label as zero-day" on the Advisory page when signed in; date input.
- **P2** Catalog editor: slug type-ahead, new-entry template, show changes before save, native delete dialog.
- **P2** Audit log in words, JSON folded.
- **P2** Admin link in header when signed in (ADR-0016; header lacks it).
- **P3** Show `catalog:gaps` in the queue.

## 7. Slop patterns to remove or avoid

Not present: gradient hero, emoji cards, marketing copy, fake numbers. Remove or watch:

- Card around every section (Advisory, About).
- Big-number tiles with sparklines first on home.
- `A · B · C` strings; chips used as plain lists.
- Internal values on public pages: Source IDs, JSON, `lastError`, "needs-key", match tiers.
- Jargon capitals ("Catalog", "Follow", "Match").
- Never add: hero banner, testimonials, "AI-powered", world maps, gauges, one invented risk score, scroll animations.

## 8. Test plan for the build

- Every page at 320, 768, 1280 px, light and dark, with real data.
- Keyboard only; VoiceOver for titles, one `h1`, table headers, live counts.
- Forced colours, 200% zoom, axe or Lighthouse plus manual pass.
- Five-second test: exploited, fixed version, affected product.

## 9. Decisions for the owner

1. Change home order (supersedes part of ADR-0059)? Recommended: yes.
2. Switch to IBM Plex? Recommended: yes, lowest priority.
3. Plain words on screen instead of `CONTEXT.md` terms? Recommended: yes.
4. Zero-Day: ship or hide? Recommended: ship with the rule stated.

## 10. Not yet covered

- Site not run or viewed; no screenshots, contrast or keyboard testing in a browser. The browser tool found no Chrome.
- NVD page, MSRC live guide, NCSC advisory list, BleepingComputer: not fetched.
- Pages only partly read: `category-page` mobile behaviour, `following-page` UX, `category-menu-list.tsx`, `filter-sheet.tsx`, admin threat and merge/skip sections.
- `read-page-head.ts`, API pagination and search limits not read.
- modern-web-guidance guides read selectively; the skill reported a newer version exists.
