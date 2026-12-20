# A product-first intelligence platform, on the stack we have

Status: Accepted. Widens the purpose in ADR-0001 and ADR-0004 and keeps the stack of ADR-0019 and ADR-0020. The research behind it is in `docs/research/` (the brief, the requested categories, Source coverage, competitors, and the brief against the plan).

## Context

The owner's brief widens the site from "vulnerabilities for watched Products" to a cyber and technology intelligence hub: about 30 navigation sections, 300+ Categories, news, releases and end-of-life data, threat actors and malware, search, AI and alerts. The competitor research found no free site that joins, per piece of software, every public Source with known exploitation, the fixed version, support status and related news, and none that says what it cannot see (ADR-0034). Free threat-intelligence data is thin and often non-commercial, and enterprise tools are far ahead there.

## Decision

- **The Product page is the centre.** A visitor sees real statistics, browses Categories, searches, and opens a Product or an Advisory to learn its status, what to fix first, the fixes and where each fact came from. Everything else feeds or links to that.
- **Four things set the site apart, in this order:** Product pages that join Advisories, fixes, releases, lifecycle and Coverage; an explainable "fix this first" list (ADR-0047); broad Category browsing (ADR-0039, ADR-0040); and visible provenance, freshness and limits (ADR-0014, ADR-0034, ADR-0043).
- **Threat actors, malware and campaigns are linked reference data** (ADR-0052), not a rival analyst platform. Dark-web collection, leaked credentials, malware samples and raw indicator feeds are out of scope.
- **Keep the stack:** Bun, TypeScript, the framework-free core, Hono, React with Vite, TanStack Router and Query, Tailwind CSS, Postgres with Drizzle and PGlite. The brief only suggested Next.js; search engines' needs are met on the current server (ADR-0050).
- **No new infrastructure without a measured need:** no microservices, queues or separate search engine. The Sync runner (ADR-0023) is the job system; Postgres does search (ADR-0048) and shared rate limits (ADR-0055).
- **The site opens to the public last** (ADR-0031). The order is in `docs/roadmap.md`.
- **Nothing invented:** every count, Coverage claim, status and fact on the site comes from stored data with a Source.

## Considered options

- **Lead with threat intelligence.** Rejected: the data we could lawfully use is thin, and analysts who need it already have MISP and OpenCTI.
- **Move the website to Next.js.** Rejected: a rewrite and a second server framework beside Hono, breaking ADR-0001 and ADR-0003, for an SEO gap that server-rendered `<head>` tags close.
- **Grow sideways: a news site plus a CVE list.** Rejected: both exist; the joined Product page does not.

## Consequences

- Each new kind of data must say how it reaches a Product page, a Category or an Advisory, or it waits.
- The Catalog's size (thousands of Products) is the main lever, so the Catalog in the database and bulk Syncs (ADR-0036, ADR-0037) come before breadth.
