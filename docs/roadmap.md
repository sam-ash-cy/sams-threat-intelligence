# Roadmap

From a working vulnerability reader to the product-first intelligence platform of ADR-0038, opened to the public last (ADR-0031). Written 2026-12-20 from `docs/research/` and ADRs 0038 to 0055. Each step is one or more PRs; the ADRs it builds are in brackets. Migrations take the next free number (0010 at the time of writing).

**Status words:** done, next, planned, proposed (waits for an owner decision), deferred.

## Done

- Foundations, Sources, merging and matching, the read API and website, stats, typed references, Coverage (ADR-0001 to 0035).
- **Scale phase:** the Catalog in the database (ADR-0036, PR #17) and bulk Syncs (ADR-0037, PR #18).

## Phase 1: Categories as a tree (next)

1. **Category tree and kinds** [0039]: migration for kind, SEO fields, icon, active and featured, `category_parents`, `category_related`; depth and cycle checks in core; catalog file keys; API fields; section and Category pages per kind. Existing Categories stay as `products`.
2. **Source terms** [0043]: `terms` on every Source, the OSV upstream table, the generated About page. Small, and every later Source needs it.
3. **Taxonomy file** [0040]: `catalog/taxonomy.yaml` with the 29 sections and the mapped groups, seeded inactive until filled. Owner reviews the mapping.

## Phase 2: Advisory enrichment and filter Categories

4. **CWE, CVSS vector, Vulnrichment SSVC, KEV ransomware use** from records already stored, via rebuild [0044].
5. **CWE and CAPEC catalogues** as a reference Source [0044].
6. **EPSS daily file** as a new Source [0044].
7. **Advisory-filter compiler** and the weakness, exploitation and severity Categories switched on [0041].

Steps 4 to 6 can run in parallel.

## Phase 3: Product intelligence and Fix this first

8. **Fix this first** per Product, per Category and over the Following list, with `has_exploit_reference` [0047].
9. **endoflife.date** lifecycle and the `endoflife-date` Identifier kind [0045].
10. **Generic CSAF adapter** (Cisco, Siemens, CISA ICS) and **MSRC** [0046].
11. **Product page rework:** status, fixes, lifecycle, per-Product stats (per year, severity, share Exploited).

Steps 9 and 10 can run beside 8.

## Phase 4: News and Category feeds

12. **Category-owned feeds** and nullable Bulletin Product [0042].
13. **Official feeds first:** CISA, national CERTs, vendor PSIRTs, CERT/CC; then outlets whose terms are read [0042, 0043].
14. **Breaking strip, publisher labels, per-CVE story gathering** [0042].

## Phase 5: Search

15. **`/api/search`** across everything, ID lookup, field filters on the 0041 compiler [0048].

## Phase 6: Admin and Suggestions

16. **Admin login** [0015, 0022], then **editors, review queue, `match_decisions`, `failing_since`, audit log** [0051], then **`/suggest`** [0015, 0016].

## Phase 7: Design and navigation

17. **Prototype** of the navy home and Product pages for owner approval, then tokens, sidebar and home page [0049, proposed]. Can start any time after step 1; doing it before most of phases 3 and 4's pages saves restyling.

## Phase 8: Threat intelligence reference

18. **ATT&CK and MISP galaxy Sources**, the `dataset` Route, profiles and relations, profile pages, links reviewed in the Admin queue [0052].

## Deferred until the owner decides

- **AI enrichment** [0053, proposed]: after phases 4 and 6, and a provider ADR.
- **Optional accounts and alerts** [0054, proposed].
- **"Is version X affected?"**: needs an ADR superseding ADR-0011, with per-ecosystem range rules.
- **Zero-day label** [0047, proposed rule].
- **Commercial use**, which decides some Sources [0043, proposed default].
- **Later Sources** each with its own ADR: GitHub Releases, package registries, VulnCheck KEV, and only with permission, ransomware.live and abuse.ch aggregates.
- **STIX export** for analysts.

## Phase 9: Launch readiness, then the public launch (last)

19. **SEO** [0050]: server-rendered `<head>`, sitemaps, `noindex` until launch.
20. **Operations** [0055]: shared rate limits in Postgres, trusted proxy header, backups and a restore test, monitoring, the launch checklist.
21. **Public launch** [0031]: flip indexing on, tick the checklist.

## Decisions waiting for the owner

Each has a recommended option first.

1. **Commercial use** (ADR-0043): treat the site as possibly commercial and leave out non-commercial Sources, or declare it non-commercial.
2. **Navigation mapping** (ADR-0040): accept the 29 sections with the groups mapped as in the table, or the 27 groups on top.
3. **Design** (ADR-0049): approve a navy prototype with dark default and light kept, or stay with ADR-0016.
4. **Zero-day** (ADR-0047): an Admin label with a vendor or CISA link, or no label.
5. **Accounts** (ADR-0054): optional accounts before launch, or after it as ADR-0015 says.
6. **AI** (ADR-0053): after news and the Admin queue, through a provider ADR, or not before launch.
