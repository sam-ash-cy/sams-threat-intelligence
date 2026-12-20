# What each page shows, in what order, built from the shared components

Status: Accepted. Refines ADR-0016's "Pages" and replaces the home and Product page order of ADR-0049 with the order below, in ADR-0016's look. Where the two differ, this ADR wins. Each page uses ADR-0056's components and ADR-0058's states, and shows a section only when its data exists.

## Latest (`/`)

A short overview, not a dashboard of every brief section:

1. Stat cards from real weekly counts (ADR-0030).
2. Search and Category entry points: the featured sections (ADR-0039).
3. Fix this first, once ADR-0047 is built, for the Following list or else the Catalog.
4. The Breaking strip of official and vendor items from the last 24 hours, once ADR-0042 is built.
5. The latest Advisories with filters, and the newest Bulletins beside them (a tab on phones, ADR-0058).

Following reuses the same feed composition, scoped to followed Products.

## Categories (`/categories`)

The browse entry point: the 29 sections as `CategoryCard`s with their description, kind and a real count for that kind (Products, Advisories, feed items or links), each opening to its children. No wall of hundreds of links.

## Category (`/categories/:slug`)

`PageHeader` with breadcrumbs, description and how it is filled ("Advisories with CWE-89 from every Source"), then by kind (ADR-0039):

- **products:** its Products, then their Advisories and Bulletins in tabs;
- **advisory-filter:** the filtered Advisories, with the rule in words (ADR-0041);
- **feed:** its Bulletins with publisher labels (ADR-0042);
- **directory:** the text, official links and related Products.

Child and related Categories follow.

## Product (`/products/:slug`)

The most important page (ADR-0038):

1. Identity: name, Vendor (ADR-0060), description and website from the Catalog (ADR-0061), Categories, Identifiers, Follow.
2. Latest version and support status, when a Source gives them (ADR-0045).
3. Fix this first for this Product, with reasons (ADR-0047).
4. Advisories with affected versions.
5. Fixes: fixed versions, Patch links and vendor remediations, each with its Source (ADR-0045, ADR-0046).
6. Releases and Bulletins.
7. Coverage, as a `SourceCoverageTable` (ADR-0034).

Sections 1 to 3 are always visible; the rest are tabs. It never implies the site knows a Visitor's version (ADR-0011).

## Advisory (`/advisories/:id`)

Split into named parts: `AdvisorySummary` (ID, Aliases, severity, Exploited), description, affected Products and versions, fixes, enrichment (CWE, CAPEC, EPSS, SSVC with dates, ADR-0044), references grouped by type (ADR-0033), Sources, timeline, and raw Source Records only on request. The page fetches; the parts only render. Source facts, derived signals and anything AI-written (ADR-0053) are labelled apart.

## Following (`/following`)

Browser-only Following with import and export (ADR-0015), stated plainly ("kept in this browser only"). A compact list replaces chips once it holds more than about 20 Products. No sign-in (ADR-0054 was rejected).

## About and Sources (`/about`)

A short method (matching tiers, Coverage), then the Sources directory built from each Source's `terms` (ADR-0043), grouped by data type, with a filter once there are more than about 20 Sources. Each shows only what is verified: name, link, data it gives, route, licence, attribution, status and limits. Unknown terms are shown as unknown.

## Not found

The not-found state of ADR-0058, with search and Category links.

## Considered options

- **The brief's 16 home-page sections at once.** Rejected: most have no data yet, and together they bury the core tasks.
- **One page design for every Category.** Rejected: a filter, a feed and a directory need different first content.

## Consequences

Pages are reworked in this order: Product, Advisory, Latest, Category and Categories, Following, About. Each in its own PR after the shared components exist, with behaviour kept and tests extended.
