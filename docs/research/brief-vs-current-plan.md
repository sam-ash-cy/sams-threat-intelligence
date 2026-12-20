# The brief against the current plan

This compares the owner's brief ([platform-brief.md](platform-brief.md)) with the ADRs and the code as of `main` at f38091a (2026-12-20). S9a (Catalog in the database) and S9b (bulk Sync) were in progress on their own branches at the time.

It draws on:

- [category-source-coverage.md](category-source-coverage.md): which data exists for each area.
- [competitors-and-positioning.md](competitors-and-positioning.md): what to borrow, what gap to fill, and the positioning.

**Nothing here is decided:** each change of direction needs its own ADR. Those ADRs are now 0038 to 0055, and the roadmap below is superseded by [`docs/roadmap.md`](../roadmap.md).

## Summary

- **The foundation already matches the brief's architecture.** It has Postgres, scheduled Syncs with retries, cursors, error logging and attribution (ADR-0008, ADR-0013, ADR-0014, ADR-0023), keys on the server (ADR-0010), rate limits, input validation (ADR-0022) and a read API (ADR-0029). Brief section 10 ("source management, synchronisation, duplicate detection, normalisation, retries, last-update times") is largely **built**.
- **The brief widens the product** from "vulnerabilities for watched Products" to a whole intelligence hub: news, threat actors, articles, accounts and AI. The positioning research recommends keeping the **Product page and "fix this first" ranking as the core**, with the 300+ Categories as browse paths, and threat intelligence as linked reference profiles.
- **Four ADRs conflict with the brief and would need superseding:**
  - ADR-0004: Categories are flat.
  - ADR-0015: no accounts until after launch.
  - ADR-0016: a calm grey style that rejects the "SOC" look.
  - ADR-0011: no version checking.
  - ADR-0031: accounts and alerts come after the public MVP (with ADR-0015).
    The rest of the brief extends existing decisions.
- **Keep the stack.** The brief only _suggests_ Next.js. The repo already uses React and Tailwind CSS. The one real gap, search engines seeing content in a browser-rendered app, can be closed on the current server.

## Section by section

| Brief §                    | What exists                                                                                  | Fits as an extension                                                                                         | Conflicts                                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Objective                | A vulnerability dashboard by Product and Category                                            | News, research and threat profiles as new kinds of Category content                                          | Scope: positioning keeps the Product page central                                                                                                 |
| 2 Visual design            | ADR-0016: Geist, grey, light and dark, colour only for severity                              | Navy tokens map onto the existing CSS variables                                                              | **ADR-0016 rejected the dark "security operations centre" look** → a new ADR                                                                      |
| 3 Navigation (30 sections) | Top bar with a Categories menu                                                               | Sidebar of 30 sections and mega-menus over the Category tree                                                 | Top bar vs sidebar: the new design ADR decides                                                                                                    |
| 4 Category database        | Flat Categories in YAML; **S9a moves them to the DB**                                        | Parent and child, ordering, icon, SEO fields, active flag, related, featured, Category-owned feeds           | **ADR-0004: "Categories are flat"** → supersede                                                                                                   |
| 5 Homepage                 | Stat tiles (ADR-0030), list, filters                                                         | Headline strip, more tiles, 16 sections                                                                      | "Tracked threat actors" and "Malware reports" need phase 8 data first. Never invent counts (the brief says so too)                                |
| 6 Articles                 | Bulletins (ADR-0012): title, link, date, text, per Product                                   | A news item owned by a Category, with tags, related CVEs and Products, and verification status               | **"Full content"** can't be republished from outlets (copyright): store headline, link and excerpt. Full text is only for our own written reports |
| 7 Vulnerability DB         | Advisories with CVSS, KEV, references (typed, ADR-0033), ranges, Sources, pages per Advisory | CWE, CAPEC, EPSS, ATT&CK techniques, "fixed in", mitigations from typed references                           | —                                                                                                                                                 |
| 8 Software DB              | Products with Identifiers, Coverage (ADR-0034), feeds                                        | Vendor, latest version, EOL (endoflife.date), supported OS, related Products                                 | —                                                                                                                                                 |
| 9 Threat intel DB          | none                                                                                         | Actors, malware, campaigns from ATT&CK and MISP galaxy; confirmed vs assessed                                | Raw IoCs: licence-limited (see coverage doc)                                                                                                      |
| 10 Live sources            | 6 Sources plus Product feeds; retries, cursors, errors, attribution                          | EPSS, endoflife.date, MSRC, CSAF, Category feeds, ATT&CK                                                     | OTX, Malpedia and ransomware.live: non-commercial or permission needed                                                                            |
| 11 AI engine               | none                                                                                         | Classification, entity extraction, summaries, duplicate detection, daily digest; labelled, sourced, reviewed | —                                                                                                                                                 |
| 12 Search                  | ⌘K palette over Products, Categories and IDs (ADR-0016)                                      | Postgres full-text search across everything, autocomplete, field filters                                     | "Search history": keep it in the browser unless accounts exist                                                                                    |
| 13 Admin panel             | Planned: Catalog editor, Suggestions, Source health (ADR-0015, ADR-0016)                     | Categories, feeds, review queue, AI settings, audit log, scheduled tasks                                     | **Roles and user management** vs one Admin (ADR-0015)                                                                                             |
| 14 User features           | Following in the browser (ADR-0015)                                                          | Optional accounts: saved items, alerts, follow vendors, CVEs and actors                                      | **ADR-0015: accounts come after the public MVP** → supersede if wanted before                                                                     |
| 15 Alerts                  | none                                                                                         | Email, digest and "what changed" alerts                                                                      | Needs accounts or at least an email address                                                                                                       |
| 16 Architecture            | Bun, Hono API, React + Vite + TanStack, **Tailwind**, Postgres/Drizzle, Docker               | Queues: the Sync runner is the job system; add a scheduler only if needed                                    | Next.js: suggested only (below)                                                                                                                   |
| 17 SEO                     | Browser-rendered app; ADR-0016 says the server should fill in titles and descriptions        | Server-rendered `<head>`, sitemap, canonical URLs, JSON-LD                                                   | Indexing empty pages: noindex Categories with no content                                                                                          |
| 18 Responsive              | ADR-0016: phone layout                                                                       | Same                                                                                                         | —                                                                                                                                                 |
| 19 Phases                  | ADR-0031 order                                                                               | Merged below                                                                                                 | Brief: design first; ADR-0031: scale first                                                                                                        |
| 20 Honest status           | Coverage (ADR-0034), "not covered" states                                                    | A status label per feature: implemented, partial, awaiting key, demo                                         | —                                                                                                                                                 |

## Key points

### Stack: keep Hono + React + TanStack, add server-rendered `<head>`

- **The brief:** it says "suggested technology: Next.js and React, Tailwind CSS". The repo already has React 19 and **Tailwind CSS 4** (`apps/web/package.json`), with a Hono API and TanStack Router and Query.
- **What Next.js would add:** server rendering, for search engines.
- **What it would cost:** rewriting the website, and a second server framework beside Hono. It would also break ADR-0001 and ADR-0003, which keep a framework-free core behind an API.
- **Recommendation:** keep the stack, and close the SEO gap on the existing server:
  - Hono serves each page's `<head>`: title, description, canonical URL and JSON-LD structured data.
  - It also serves `sitemap.xml` and `robots.txt`.
  - Google renders JavaScript pages ([Google Search docs](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)), so the body can stay rendered in the browser. Correct `<head>` tags matter most for link previews and other crawlers.
- **Revisit only if** search traffic later shows it falls short: TanStack Start is the same router with server rendering.

### Categories: a tree in the database

S9a puts Categories in Postgres. On top of that, the tree needs a new ADR superseding ADR-0004's "flat":

- **Hierarchy:**
  - a `parent` link, with a depth limit of 3 to keep navigation simple;
  - `position` for ordering;
  - an `active` flag;
  - `featured`;
  - related Categories.
- **Content:** description, icon name (from the existing Lucide set), SEO title and description.
- **A `kind`:**
  - **A**, Product-backed;
  - **B**, a saved filter over Advisories, such as `cwe in (89)` or `kev = true`;
  - **C**, feed-backed news;
  - **D**, directory only.
- **Category-owned feeds** for kind C. A Bulletin today belongs to one Product (ADR-0012), so a news item needs a Category owner too.
- **Seeding:** use the brief's 30 sections as the top level, map the 27 requested groups under them, and put the requested items below those, through S9a's idempotent import.
  - **De-duplicate on the way in.** 17 names appear in two groups: Artificial Intelligence News, Authentication Bypass, Business Email Compromise, Cloud Vulnerabilities, Corporate Data Exposure, Domain Intelligence, GPU Security, Geopolitical Cyber Threats, Mobile Device Forensics, Mobile Malware, Post-Quantum Cryptography, Ransomware Groups, Security Auditing, Security Conferences, Threat Intelligence Platforms, Vendor Security Advisories, Vulnerability Scanners. Rule: an exact-name duplicate becomes one Category under two parents; the seeding PR's test checks no name is seeded twice.
  - A child can sit under **two parents**, as a Product can sit in two Categories today. This avoids duplicates.
- **The brief's 30 navigation sections and the 27 requested groups don't line up exactly.**
  - The brief splits out Zero-Day, Exploits, Ransomware, Threat Actors, Data Breaches, Vendors and IoT.
  - The groups add Mobile & Telecom, Email & Messaging, Dark Web and Pentest.
  - **Recommendation:** use the 30 brief sections as top-level navigation, map the 27 groups into them, and keep the leftover groups as children. The exact mapping is one small reviewable YAML file in the seeding PR.

### Articles and news: headline, link, excerpt

- **Stored:**
  - a news item with headline, link, date, publisher and the feed's own summary;
  - tags, Categories, and related CVEs, Products, actors and malware;
  - "source confidence" and "verification status".
- **Full content:**
  - **only for reports the site writes itself**, such as a daily digest. Even then, a person reviews AI-written text, as the brief requires;
  - **never copied from outlets.** BleepingComputer's user agreement, for example, limits storing its content to personal, non-commercial use ([user agreement](https://www.bleepingcomputer.com/user-agreement/)).
- **"Featured image":** don't hot-link or copy outlet images. Use the Category icon instead.

### Threat actors, malware and IoCs

- **Profiles:**
  - built from MITRE ATT&CK (royalty-free, attribution required) and the MISP galaxy (CC0/BSD);
  - fields: aliases, description, motivations, sectors, techniques, associated malware and campaigns, and linked news and Advisories.
- **"Confirmed vs assessed":** each fact carries its source and a label. ATT&CK and CISA facts count as "reported by the source"; our own inference is "assessed".
- **Raw IoC feeds:** skip for now. The licences are non-commercial or paid (OTX, Malpedia, parts of abuse.ch), and the positioning research found no gap worth filling there.

### AI engine

- **Model:** use the latest Claude models through the Claude API, with the key only on the server (ADR-0010):
  - Claude Haiku 5.5 (`claude-haiku-5-5`) for high-volume tagging and classification;
  - Claude Sonnet 5.5 (`claude-sonnet-5-5`) for summaries and the daily digest;
  - Claude Opus 5.5 (`claude-opus-5-5`) only where quality matters more than cost.
  - Check pricing and limits in the Claude docs before building; it isn't researched here.
- **Rules from the brief, made enforceable:**
  - AI output is stored separately from source facts, with the model, time and input sources, and shown with a label.
  - AI may **classify, extract, summarise and link**. It may never set severity, KEV or exploit status, attribution, or create Advisories.
  - CVE IDs are extracted with a regex first, using the existing Alias extraction (ADR-0012); AI handles what regex can't, such as vendors and actor names.
  - Anything "high-impact" waits in the Admin review queue before it shows. That covers actor attribution, "zero-day" labels and digest text.
- **Security:** feed text is untrusted input and can carry prompt injection. Treat model output as untrusted too: validate it with zod against a closed list of Categories and IDs, never render it as HTML, and never let it call tools. This needs an ADR next to ADR-0022.

### Accounts and alerts

- **The conflict:** ADR-0015 has visitors Follow in their own browser with no account, and accounts come after the public MVP.
- **What the brief wants:** registration, saved items, alerts and email.
- **Options:**
  1. Keep accounts **after** launch, as ADR-0015 says.
  2. Build **optional** accounts before launch, keeping no-signup Following as the default. This is the only route to email alerts.
- **Recommendation:** option 2, so that alerts exist when the site opens. It means superseding the accounts timing in both ADR-0015 and ADR-0031. It brings personal data, so it needs:
  - a privacy notice and data export and delete;
  - passkeys, or email magic links rather than passwords, to avoid storing password hashes for the public;
  - an ADR superseding the accounts part of ADR-0015.

### Search

- **Now:** Postgres full-text search with `tsvector` columns and GIN indexes across Advisories, Products, Categories, news and profiles, which matches the brief's "PostgreSQL full-text search initially".
- **Additions:** autocomplete from the existing ⌘K palette, and field filters (`kev:true`, `epss>0.5`, `cwe:89`).
- **Later:** a separate search service only when Postgres measurably falls short.

### ADR-0031: the public launch stays last

The brief's phase 10 ("security testing, SEO, performance, deployment") is the same idea as ADR-0031. Everything below runs for the Admin only until the final phase.

## Revised roadmap

Each phase is one or more PRs. The ADRs each phase needs are in brackets.

0. **S9a: Catalog in the database** (in progress) [0017, 0036].
1. **S9b: bulk Sync** (in progress) [0018, 0037].
2. **Category tree:** nesting, ordering, SEO fields, kinds A–D, Category-owned feeds, and seeding the 30 sections with 300+ children [new: supersedes 0004; refines 0012, 0017].
3. **Admin and Suggestions:** login, `/admin` (Catalog and Category editor, Sources, review queue, audit log), and `/suggest` [0015, 0016, 0022].
4. **Design system and navigation (brief phase 1):**
   - navy tokens, sidebar with 30 sections, mega-menus;
   - a dashboard home with tiles and section blocks, showing only real counts;
   - section landing pages [new: supersedes 0016's visual system].
5. **Product page and "fix this first" (the core):**
   - CWE and CAPEC, EPSS, endoflife.date, MSRC Patch Tuesday, a generic CSAF adapter;
   - fixed-in version, per-Product stats, malicious-package Category, VulnCheck KEV [new: prioritisation rule; new Sources each with an ADR like 0024 and 0025].
6. **News and intelligence items (brief phase 3, without search):**
   - news Sources, official alerts (CISA, NCSC, vendor PSIRTs) before outlets;
   - breaking strip, trending with reasons;
   - per-CVE cards collecting articles, verification chip [new: news items, refines 0012 and 0014].
7. **Search:** Postgres full-text search across everything, autocomplete, field filters [new].
8. **Threat intelligence reference:**
   - ATT&CK and MISP galaxy, actor and malware profiles;
   - a relationship panel, and ATT&CK techniques on Advisories [new].
9. **AI engine:** classification, extraction, summaries, de-duplication and a daily digest; labelled, sourced, reviewed [new: AI rules + security].
10. **Optional accounts and alerts:**
    - saved items, follow vendors, CVEs and actors;
    - email digest, "what changed" alerts, webhooks;
    - "is version X affected?" [new: supersedes the accounts timing in 0015 and 0031, and 0011].
11. **Launch readiness:** server-rendered `<head>`, sitemap, structured data, STIX export, security testing, performance, backups, monitoring, shared rate limits, trusted proxy header [0029, 0031, new: SEO].
12. **Public launch, last** [0031].

Phases 5–9 can run partly in parallel once phase 2 lands, because they touch different Sources and pages. Phase 4 can start any time after phase 2, so the new look arrives before most new pages are built.

## Design direction

### The brief's tokens and contrast

WCAG 2.x contrast ratios, computed 2026-12-20. The thresholds are 4.5:1 for body text, 3:1 for large text and interface parts.

| Foreground                                          | on #07111F (page) | on #101D2D (panel) | on #16263A (card)         |
| --------------------------------------------------- | ----------------- | ------------------ | ------------------------- |
| White #FFFFFF                                       | 18.94 ✅          | 16.99 ✅           | 15.30 ✅                  |
| Off-white #E6EDF5 (suggested body text, less glare) | 16.05 ✅          | 14.40 ✅           | 12.97 ✅                  |
| Blue-grey #8FA3BF (suggested secondary text)        | 7.36 ✅           | 6.60 ✅            | 5.94 ✅                   |
| Blue-grey #7D8FA9                                   | 5.75 ✅           | 5.16 ✅            | 4.64 ✅                   |
| Blue-grey #6B7C93                                   | 4.45 ❌           | 3.99 ❌            | 3.59 ❌ (large text only) |
| Electric blue #268CFF (links, accent)               | 5.66 ✅           | 5.08 ✅            | 4.57 ✅ (just)            |
| Cyan #36D5F2 (highlights)                           | 10.78 ✅          | 9.68 ✅            | 8.71 ✅                   |

- **Buttons:** white text on an electric-blue button is **3.35, which fails** for normal text. Use navy #07111F text on blue (5.66) or on cyan (10.78), or a darker blue fill.
- **Secondary text:** "Muted blue-grey" must be #7D8FA9 or lighter. #8FA3BF is recommended.
- **Borders:** a hairline such as #22344B is about 1.5:1 against the page. That's fine for decorative dividers, but focus rings and input borders need 3:1, so use the electric blue for focus.
- **Severity colours** (ADR-0016) need re-validating on navy before use. Keep the shape-plus-label rule, so colour is never the only signal.

### Patterns worth taking from the inspiration screenshot

The screenshot shows a third-party analyst product. It isn't stored in this repository, and nothing of its name, logo or exact layout is copied. These are the general patterns:

1. **A collapsible left sidebar** of the main sections, with icons and expandable groups. It fits the 30 sections better than a top bar.
2. **A search bar in the top bar** across the full width, with alerts and account icons on the right.
3. **A row of four stat tiles**, each with a large count, a small "+N in 24 h" change, and an icon.
4. **Ranked horizontal bar lists** ("most active …" over three months): the top ten with thin bars.
5. **A ranked CVE list** with a score on the right.
6. **A latest-reports table:** a type icon, title, date, source, tag chips and status chips.
7. **Status chips:** small outlined labels for status and sharing level.

### How to make it ours

- **Product-first, not analyst-first.** The dashboard's ranked list is **"Fix this first"**: KEV, EPSS and severity across followed or selected Products, each row with its reason ("Exploited · EPSS 0.94 · fix in 8.3.4"). This replaces a generic "most active".
- **No world map or radar charts.** We have no lawful country-targeting data, and ADR-0016 rightly found them busy. Use ranked lists and sparklines; the `dataviz` rules apply.
- **Calm, kept from ADR-0016:**
  - navy instead of grey, but colour still only for severity, Exploited and accent;
  - the brief's "restrained glow" limited to the focus ring and the active sidebar item;
  - no gradients on data.
- **Our own chips:**
  - severity, a shape plus label;
  - Exploited, a solid pill;
  - source confidence (Reported / Assessed / AI-labelled);
  - Coverage ("3 of 4 Sources");
  - TLP-style sharing labels don't apply to public data, so don't use them.
- **Type:** keep Geist Sans and Mono (ADR-0016). Monospace IDs and tabular numbers suit a dense dashboard.
- **Dense but readable:** 40 px rows, a 4 px grid, and 1 px borders on cards instead of shadows (cards are #16263A on a #07111F page).

## Decisions for the user

Each has a recommended option first.

1. **Positioning:**
   - **Recommended:** Product-first: one page per piece of software, with "fix this first" as the headline feature, and Categories as browse paths.
   - Alternative: lead with threat intelligence.
2. **Stack:**
   - **Recommended:** keep Hono + React + Vite + TanStack + Tailwind, and add server-rendered `<head>` and a sitemap.
   - Alternative: move the website to Next.js.
3. **Category navigation:**
   - **Recommended:** the brief's 30 sections at the top level, the 27 requested groups mapped into them, and children allowed under two parents.
   - Alternative: the 27 groups as the top level.
4. **When to restyle:**
   - **Recommended:** a design phase (4) right after the Category tree and Admin, so new pages are built in the new look.
   - Alternative: restyle at the very end.
5. **Dark only or both modes:**
   - **Recommended:** dark navy default, with a light mode kept (ADR-0016 designs both, and many people read long text better in light).
   - Alternative: dark only.
6. **Commercial or not:**
   - **Recommended:** decide now. If the site may ever carry ads or a paid tier, leave out OTX, Malpedia, ransomware.live and abuse.ch MalwareBazaar and URLhaus until their owners give permission.
   - Alternative: stay non-commercial and use them, with attribution.
7. **News content:**
   - **Recommended:** headline, link, date and the feed's own excerpt, linking out, with official alerts first.
   - Alternative: ask outlets for permission to show more.
8. **Accounts:**
   - **Recommended:** optional accounts before launch (phase 10), passkeys or magic-link sign-in, Following without an account stays the default.
   - Alternative: accounts after launch, as ADR-0015 says.
9. **Threat intelligence breadth:**
   - **Recommended:** actor and malware profiles from ATT&CK and MISP galaxy (phase 8). Skip dark-web data and raw IoC feeds.
   - Alternative: add IoC feeds with permission.
10. **"Zero-day" label:**
    - **Recommended:** only when KEV and the vendor confirm exploitation before a fix existed, under a documented rule.
    - Alternative: no zero-day label at all.
11. **AI:**
    - **Recommended:** Claude Haiku 5.5 for tagging and Sonnet 5.5 for summaries, the key on the server, every AI output labelled, nothing high-impact shown without Admin review.
    - Alternative: no AI until after launch.
