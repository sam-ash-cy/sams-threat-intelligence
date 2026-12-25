# Roadmap

From a working vulnerability reader to the product-first intelligence platform of ADR-0038, opened to the public last (ADR-0031). Written 2026-12-20 from `docs/research/` and ADRs 0038 to 0061. Each step is one or more PRs; the ADRs it builds are in brackets. Migrations take the next free number (0010 at the time of writing).

**Status words:** done, next, planned, deferred.

## Done

- Foundations, Sources, merging and matching, the read API and website, stats, typed references, Coverage (ADR-0001 to 0035).
- **Product page (D1):** `/products/:slug` in ADR-0059's order, with lifecycle, Fixes and per-Product counts (roadmap step 11).
- **Vendor page (D4):** `/vendors/:slug` with the Vendor's Products, Advisories, Fix this first, Bulletins and Coverage summary (ADR-0060, ADR-0059).
- **Advisory page (D2):** `/advisories/:id` in ADR-0059's order, with each CWE's CAPEC attack patterns and the vendor-fix panel from CSAF and MSRC (ADR-0046, roadmap 10b).
- **Category feeds (E1):** `category_feeds` with publisher and terms, nullable Bulletin Product, a Category's news from its own feeds, and seven official CISA and NCSC feeds in `catalog/taxonomy.yaml` (ADR-0042, ADR-0043, migration 0016; roadmap steps 12 and 13).
- **ATT&CK and MISP profiles (G1):** the `mitre-attack` and `misp-galaxy` `dataset` Sources, threat profiles, aliases and reported relations rebuilt from their records, and `/api/threat-profiles` (ADR-0052, migration 0018; roadmap step 18a).
- **Threat profile pages (G2):** `/threat-profiles` and one profile's page with aliases, relations, linked items and each Source's licence notice; the Admin's `assessed` relations with a reason; Advisories and Bulletins that mention a profile's ATT&CK ID, linked only once confirmed in the Admin queue (ADR-0052, migration 0022; roadmap step 18b).
- **Catalog growth** (ADR-0061): C5, C6 and D3, about 2,000 Products and 390 Vendors in `catalog/`.
- **Scale phase:** the Catalog in the database (ADR-0036, PR #17) and bulk Syncs (ADR-0037, PR #18).
- **Admin login (F1):** `/admin` sign-in with the argon2id hash in `ADMIN_PASSWORD_HASH` (`bun run admin:hash-password`), server-side sessions in `admin_sessions` (migration 0017), CSRF token and cross-site check, login lockout, and the Admin-only guard F2's routes sit behind (ADR-0015, ADR-0022, ADR-0051).
- **Admin review queue and Sync now (F2, core):** possible Matches to confirm or reject (`match_decisions`, kept across rebuilds), Sources with `failing_since` and a rate-limited "Sync now" per Source on the server's runner, and every Admin write in `admin_audit` (ADR-0051, ADR-0063, migration 0019). Then F2b, first part (done, #54): the Catalog editor for Products, Identifiers and Categories as catalog YAML, saved by the `catalog:load` importer with a live filter count, and undoing a match decision. The rest of the review queue (`merge_conflicts`, `source_skips`, zero-day labels) and Source `terms` on `/admin` follow (F2b, second part).

## Waves

The phases below say what is built; the waves say when. Sessions in a wave run in parallel, one PR each, and the owner merges. Migration numbers are claimed in merge order, so the ones shown can shift.

| Wave             | Sessions                                                                                                                                                                                                                                                                                                                                                                                         | Needs                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| **A** (running)  | A1 Category tree [0039, migration 0010] · A2 Source terms [0043] · A3 UI tokens and primitives [0056]                                                                                                                                                                                                                                                                                            | —                                      |
| **B**            | B1 taxonomy file [0040] · B2 CWE, CVSS vector, SSVC, KEV ransomware use [0044, 0011] · B3 EPSS [0044, 0012] · B4 header, footer freshness, filters [0057] · B5 page states and responsive rules [0058] · **B6 Vendors and `catalog:gaps` [0060]**                                                                                                                                                | A1 for B1; A2 for B3; A3 for B4 and B5 |
| **C**            | C1 CWE and CAPEC catalogues and the filter compiler [0041, 0044] · C2 Fix this first [0047] · C3 endoflife.date [0045] · C4 CSAF and MSRC [0046] · **C5 Catalog growth 1: vendors, languages, operating systems, databases, web servers, browsers and desktop [0061]** · **C6 Catalog growth 2: cloud and containers, network and infrastructure, security products, IoT and industrial [0061]** | B1, B2, B3; B6 for C5 and C6           |
| **D**            | D1 Product page [0059] (done) · D2 Advisory page [0059] (done) · **D3 Catalog growth 3 (done): frameworks and libraries, packages by ecosystem, CMS and web apps [0061]** · D4 Vendor page [0060, 0059] (done)                                                                                                                                                                                   | C                                      |
| **E**            | E1 Category feeds, official first [0042] (done) · E2 Breaking strip, publisher labels, news per CVE [0042] (done) · E3 search [0048] (done) · E4 Latest, Categories and Category pages [0059] (done) · E5 Following (with Vendors) and About pages [0059, 0060] (done)                                                                                                                           | D; E1 before E2 and E3                 |
| **F**            | F1 Admin login (done) → F2 review queue, audit log, Sync now (done) → F2b editors and undo, rest of the queue [0051] (done) → F3 `/suggest` [0067] (done)                                                                                                                                                                                                                                        | E                                      |
| **G**            | G1 ATT&CK and MISP profiles [0052] (done) → G2 profile pages and reviewed links (done) → G3 CAPEC links, name mentions                                                                                                                                                                                                                                                                           | F2 for G2                              |
| **H** (optional) | H0 AI provider ADR → H1 AI suggestions [0053]                                                                                                                                                                                                                                                                                                                                                    | E, F                                   |
| **I**            | I1 SEO [0050] (done) · I2 operations [0055] (done) · I3 launch checklist [0055, 0043] (in review) · I4 full UI and site review                                                                                                                                                                                                                                                                   | everything above                       |
| **Launch**       | Switch indexing on, tick the checklist [0031]                                                                                                                                                                                                                                                                                                                                                    | I                                      |

The longest chain is A1 → B1 and B2 → C1 and C2 → D1 → E → F → I → launch. Catalog growth (C5, C6, D3) is what turns the site from 9 Products into about 2,000, so it starts as soon as Vendors exist.

## Phase 1: Categories as a tree (next)

1. **Category tree and kinds** [0039]: migration for kind, SEO fields, icon, active and featured, `category_parents`, `category_related`; depth and cycle checks in core; catalog file keys; API fields; section and Category pages per kind. Existing Categories stay as `products`.
2. **Source terms** [0043]: `terms` on every Source, the OSV upstream table, the generated About page. Small, and every later Source needs it.
3. **Taxonomy file** [0040]: `catalog/taxonomy.yaml` with the 29 sections and the mapped groups, seeded inactive until filled, with slug, name, kind, section and parents only; filters are added in step 7 and feeds in step 12, once their schemas exist. Owner reviews the mapping. Seed it with `bun run catalog:seed-taxonomy`.
   - **3a. Level 3 (follow-up PR):** the ~800 requested items under their groups, with the 17 repeated names merged into one Category with two parents.
   - **3b. Section order (follow-up PR):** a `position` column for sections (a migration) so the menu and `/categories` show the brief's order instead of alphabetical. Not done in the pre-launch follow-ups: it needs a migration and a new catalog key through the importer, the Catalog editor and the API, so it is its own PR, after I2's migration merges. The section descriptions are in `taxonomy.yaml`.

## Phase 1b: Shared UI foundation (beside phase 1)

UI-1. **Tokens and primitives** [0056]: the token layer, `Card`, `Button` and the other primitives, `docs/ui/component-catalog.md`.
UI-2. **Shell** [0057]: header with the phone drawer, footer with server freshness (`/api/sources` gains intervals and `freshness`), shared filters with the phone sheet.
UI-3. **States** [0058]: the full state set, no silent `null`s, the Bulletins tab on phones.

Only the web app changes, so this runs in parallel with phase 1.

## Phase 1c: Vendors and Catalog growth

- **Vendors** [0060]: `vendors`, `vendor_names`, `products.vendor_id`, catalog keys, `catalog:gaps`, the Vendor API and page, Following a Vendor.
- **Catalog growth** [0061]: about 2,000 Products and 300 Vendors in domain files, each Product with a verified exact or name Identifier, imported with `catalog:load`, in three batches (C5, C6, D3).
  - **Commercial WordPress plugin and theme slugs (D3 follow-up):** Slider Revolution, WPBakery, Divi and the others have CPE and CVE names but no `wordpress-plugin` or `wordpress-theme` Identifier. Left: read the slugs from a Wordfence Sync (it needs `WORDFENCE_API_KEY`); no slug was guessed, since ADR-0061 asks for verified Identifiers.

## Phase 2: Advisory enrichment and filter Categories

4. **CWE, CVSS vector, Vulnrichment SSVC, KEV ransomware use, and `has_exploit_reference`,** from records already stored, via rebuild [0044, 0047].
5. **CWE and CAPEC catalogues** as a reference Source [0044]. Done (C1): checked weekly, the runner's longest interval.
6. **EPSS daily file** as a new Source [0044].
7. **Advisory-filter compiler** and the weakness, exploitation and severity Categories switched on [0041]. Done (C1, migration 0014); `zeroDay` waits for the Admin labels (ADR-0047).

Steps 4 to 6 can run in parallel.

## Phase 3: Product intelligence and Fix this first

8. **Fix this first** per Product, per Category and over the Following list [0047].
   - **8a. Filter Categories (follow-up PR, after C1):** rank Categories of kind `advisory-filter` by adding the compiled filter to the Fix this first query. Done: the filter's Advisories Matched to some Product in the Catalog rank, with a Fix this first tab on the Category page.
   - **8b. "Fixed in … (OSV)" reason (follow-up):** once fixed-version data from OSV is stored per Advisory. Done: read from the OSV ranges already stored in `advisories.affected` (ADR-0045), only for the Matched Products' packages, up to three versions, then "and N more". The ranges are read by `describeStatedVersions`, as the Fixes tab reads them.
   - **8c. "Exploited before a fix" label (follow-up, Wave F):** the zero-day label set by an Admin with a vendor or CISA link [0047].
   - **8d. Speed check (follow-up):** time the list on a large Category; the EPSS lookup runs once for every Advisory in scope. Done: on Postgres 17 with 300,000 Advisories, a 600-Product Category (158,000 Advisories in scope) took 5.2 s; EPSS now comes from a lateral join, which Postgres no longer runs twice per row, and it takes 2.3 s; one Product 0.4 s to 0.14 s. `/api/fix-first` reads each scope at most once a minute and shares it. JIT added about 5 s more on large lists, so I2 should turn `jit` off (ADR-0055). Numbers are in the PR. The whole Catalog (`?catalog=true`), timed on PGlite with the full Catalog (1,970 Products): 50,000 Advisories with 100,000 Matches took 1.4 to 3.3 s, 200,000 Advisories with 400,000 Matches 2.6 to 3.8 s. PGlite is single-threaded and slower than Postgres, and the answer is shared for a minute, so it was not optimised.
9. **endoflife.date** lifecycle and the `endoflife-date` Identifier kind [0045].
10. **Generic CSAF adapter** (Cisco, Siemens, CISA ICS) and **MSRC** [0046].

- **10a. Cisco (follow-up):** Cisco's `provider-metadata.json` answers 403 to non-browser clients and its openVuln API needs an OAuth client; add it once the owner registers an API client.
- **10b. Vendor fixes on the Advisory page (follow-up, with 11). Done (D2):** show the stored CSAF and MSRC remediations (vendor fix, workaround, mitigation) per Product, not only as Patch links. The Product page's Fixes tab shows them too, from the records naming that Product (pre-launch follow-ups).
- **10c. CSAF signatures (follow-up):** check each document's OpenPGP signature against the provider's published keys. Done: keys pinned in `csaf-signing-keys.ts`; unsigned or failing documents are skipped, and a Sync where none verifies fails, as after a key change.
- **10d. CISA ICS Coverage (follow-up):** choose which CPE vendors CISA ICS counts as covering [0062]. Done: none, since its documents carry no CPEs (ADR-0062); revisit when they do.

11. **Product page rework:** status, fixes, lifecycle, per-Product stats (per year, severity, share Exploited). Done (D1): latest version and support above the tabs, Fix this first always shown, a Fixes tab from stated ranges and Patch links (`/api/products/:slug/fixes`), counts on the Advisories tab.

Steps 9 and 10 can run beside 8.

## Phase 4: News and Category feeds

12. **Category-owned feeds** and nullable Bulletin Product [0042]. Done (E1, migration 0016).
13. **Official feeds first:** CISA, national CERTs, vendor PSIRTs, CERT/CC; then outlets whose terms are read [0042, 0043]. Done for CISA (news, alerts, joint advisories, analysis reports, ICS and ICS medical advisories) and the UK NCSC, each with its terms read. Left out by their terms: CERT/CC (commercial use needs SEI's permission) and Microsoft's MSRC RSS (non-commercial). Not yet: CERT-EU and ACSC (feed URLs time out), Cisco PSIRT (terms page not readable without a browser), outlets.
    - **13a. Product feed publisher and terms. Done (E2):** a Product feed may be an object with `publisher`, `publisher-kind` and `terms`; feed terms may name a `licence` and `licence-url` (NCSC links the OGL).
    - **13b. Permission requests (owner):** CERT/CC (permission@sei.cmu.edu) and MSRC, for commercial use of their feeds.
14. **Breaking strip, publisher labels, per-CVE story gathering** [0042]. Done (E2, migration 0020): Bulletins keep the Aliases they name and a link key; one link from several feeds shows once; an Advisory page lists the Bulletins naming its Aliases; each Bulletin shows "Official", "Vendor" or "Reported by" its publisher; Latest shows the Breaking strip after Fix this first (ADR-0059); feed cards count their feeds' Bulletins, one link from two feeds once. Done in the pre-launch follow-ups: each Advisory row in a list says how many Bulletins name it (`bulletinCount`), and the old items of a feed moved from a Product to a Category follow the feed to its new owner on rebuild.

## Phase 5: Search

15. **`/api/search`** across everything, ID lookup, field filters on the 0041 compiler [0048].
    - **Done (E3):** `/api/search` groups Advisories (any Alias first, then words ranked among the newest 200 matches, narrowed by field filters compiled by the 0041 compiler), Products, Vendors, Categories (a CWE's weakness Categories first), Bulletins (words in the title, migration 0021) and threat profiles; a query that is only an ID returns `idMatch`. The `/search` page shows the groups and opens an ID match at once; Latest's box and the ⌘K palette lead there. Threat profiles show on the page too (pre-launch follow-ups). Each group now carries its full match count, with an "All N" link to its list page, and `/api/advisories` takes the same field filters in `q`. Left: paging past 5 per group in the search page itself, and saved searches and history in the browser.

## Phase 6: Admin and Suggestions

16. **Admin login** [0015, 0022] (done, F1), then **review queue, `match_decisions`, `failing_since`, audit log** [0051], with an Admin-only **Sync now** button per Source [0063] (done, F2), then the **editors** and the rest of the review queue (F2b, done), then **`/suggest`** [0015, 0016, 0067] (done, F3).
    - **Done (F3):** `/suggest` takes a new Product, or an Identifier, feed or correction for a tracked one; `POST /api/suggestions` (JSON only, 3 a minute per IP, spam trap, 500 waiting at most, migration 0027) links a Product already tracked; `/admin` accepts into the Catalog editor or rejects, each audited. Left: ADR-0016's live Identifier lookup, and clearing old decided Suggestions.

## Phase 7: Navigation and home page

17. **The 29 sections in the top bar's Categories menu, and the product-first home and Product page order**, in ADR-0016's grey look [0040, 0059]. The navy look and sidebar were rejected. Pages are reworked one PR each, in ADR-0059's order (Product, Advisory, Latest, Category and Categories, Following, About), after phase 1b.
    - **17a. Latest, Categories and Category pages (E4). Done:** Latest has search, the featured sections and Fix this first (Following list, else the Catalog) above the list; Category cards show kind, description and a count down the tree; a section with no Products of its own shows its Categories. Section descriptions are in `taxonomy.yaml` (pre-launch follow-ups). Left: the brief's section order (3b). An existing database gets the featured sections from `bun run catalog:seed-taxonomy`.

## Phase 8: Threat intelligence reference

18. **ATT&CK and MISP galaxy Sources**, the `dataset` Route, profiles and relations, profile pages, links reviewed in the Admin queue [0052].
    - **18a. Data and read API (G1). Done:** the `mitre-attack` and `misp-galaxy` Sources (weekly, `dataset` Route), `threat_profiles`, `threat_profile_aliases` and `threat_relations` (migration 0018), rebuilt from stored records after each Sync, and `GET /api/threat-profiles` and `/api/threat-profiles/:sourceId/:externalId`. MISP reads only its threat-actor and tool clusters. Import with `bun run sync mitre-attack` and `bun run sync misp-galaxy`.
    - **18b. Profile pages and reviewed links (G2). Done:** `/threat-profiles` and `/threat-profiles/:sourceId/:externalId`; the Admin's `assessed` relations with a reason (`threat_relations.reason`); Advisories and Bulletins whose text names a profile's ATT&CK ID wait in the Admin queue and show on the profile once confirmed (`threat_profile_links`, migration 0022).
    - **18c. More reviewed links (G3):** techniques to CAPEC from CAPEC's own ATT&CK mappings (the CAPEC import must keep them first), and mentions by name or alias, both through the same queue.

## Deferred

- **AI enrichment** [0053]: after phases 4 and 6, and a provider ADR.
- **Accounts and alerts**: after the public launch [0015, 0031]; ADR-0054 is the starting design.
- **"Is version X affected?"**: needs an ADR superseding ADR-0011, with per-ecosystem range rules.
- **Later Sources** each with its own ADR: GitHub Releases, package registries, VulnCheck KEV, and only with permission, ransomware.live and abuse.ch aggregates.
- **STIX export** for analysts.

## Phase 9: Launch readiness, then the public launch (last)

19. **SEO** [0050]: server-rendered `<head>`, sitemaps, `noindex` until launch. Done (I1): `SITE_URL` and the launch switch `SITE_INDEXING` (off by default). Threat profile pages have their `<head>` and a `threat-profiles` sitemap (pre-launch follow-ups).
20. **Operations** [0055]: shared rate limits in Postgres, trusted proxy header, backups and a restore test, monitoring, the launch checklist. I2 (done) did all but the checklist: the API limit, login lockout and Sync now limits in an `UNLOGGED` `rate_limits` table, `jit` off on the database, `db:back-up` and `db:test-restore` (CI restores a dump), `/health/sync` for an uptime monitor, and `.env.site` for the Docker site's secrets; see `docs/operations.md`. I3 (in review) wrote the checklist, `docs/launch-checklist.md`: every owner step with its command or setting, and `bun run launch:check`, which fails while a launch setting is missing or a Source that runs is `needs-review` (ADR-0043); compose.yaml restarts the site and Postgres after a crash. The host is decided in ADR-0076: one Hetzner server behind Cloudflare (Registrar, DNS, Tunnel, Access on the Admin, R2 backups), with its steps in section 0 of the checklist.
21. **Full UI and site review**: every page, at phone, tablet and desktop widths, in light and dark modes. For each page, check the design, where each element sits, what information is shown and whether any is missing, wrong or confusing, the empty, loading and error states, and keyboard and screen-reader use. The owner walks through it with the findings; fixes land before the launch. It also covers the pages no session could open in a browser while they were built (Waves B onward).
    21a. **Full security sweep and code-quality audit** [0022, 0055]: after every pre-launch PR merges, one session reviews the whole codebase for security (ADR-0022's rules, secrets in all of git history, dependencies, the Docker image, response headers) and for code quality (bugs, load, untested risky code, what to delete). Its fixes land before the launch; the steps are in section 6 of the launch checklist.
22. **Public launch** [0031]: flip indexing on, tick the checklist. The checklist also needs EPSS confirmed with FIRST and shown with FIRST's credit [0044].

## Decisions the owner made (2026-12-20)

1. **Commercial use** (ADR-0043): the site is treated as possibly commercial; non-commercial Sources stay out unless their owners agree.
2. **Navigation** (ADR-0040): the 29 brief sections on top, the 27 groups mapped under them.
3. **Design** (ADR-0049): keep ADR-0016's grey look and top bar; the navy look and sidebar are rejected.
4. **Zero-day** (ADR-0047): only an Admin label with a vendor or CISA link.
5. **Accounts** (ADR-0054): after the public launch.
6. **AI** (ADR-0053): after news and the Admin queue, through a provider ADR.
