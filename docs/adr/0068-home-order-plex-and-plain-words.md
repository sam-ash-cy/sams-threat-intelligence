# Home page order, IBM Plex, plain words on screen, and the Zero-Day rule stated

Status: Accepted; superseded in part by ADR-0074 (the home page order and the header links). Supersedes ADR-0059's order of the home page and ADR-0016's choice of Geist. Keeps ADR-0016's colours, severity rule and layout grid, and CONTEXT.md's terms in code.

## Context

The UI review (`docs/research/ui-review-research.md`) walked three visitor tasks: "is my product affected by anything exploited?", "find CVE-XXXX" and "what's new today?". On the home page each one started below the first screen: four stat tiles, the search box, category chips and two Fix this first lists came before the first Advisory. There was no list of every Product or Vendor, so "is my product affected" needed a search that already knew the name. Screen text used CONTEXT.md's capitalised terms (Bulletins, the Catalog, Sources), which mean little to a first-time visitor. Every in-app navigation reset the tab title to "Threat Intel", so tabs and history entries could not be told apart.

## Decision

- **Home order:** one heading saying what the site is, one sentence with this week's numbers (each a link to its filtered list), the one search box, then the Advisory list, so the first rows are in the first screen at 375, 768 and 1440 px. Fix this first, featured categories and the official news of the last 24 hours follow the list. The four stat tiles stay on `/following` only.
- **New index pages:** `/products` and `/vendors`, A to Z, with a name filter kept in the URL (`?q=`), and `/news` for every Bulletin. `GET /api/products` with no `slug` lists every Product with its Vendor's name.
- **Navigation:** Advisories, Products, Vendors, Categories, News, Following, About. The menu drawer takes over below 1024 px. The planned pages' slots are in `docs/ui-design.md`.
- **Type:** IBM Plex Sans for text and IBM Plex Mono for IDs, versions and vectors, self-hosted from `@fontsource` (OFL-1.1); no font CDN. `font-size-adjust: from-font` keeps the fallback's size while Plex loads.
- **Severity colours** are stepped darker in light mode (critical `#c4213f`, high `#b85c00`, medium `#8a6a00`) so each shape reaches 3:1 on page and surface; the word beside the shape still carries the meaning (ADR-0016). `token-contrast.test.ts` checks every pair in both themes.
- **Plain words on screen; CONTEXT.md terms in code.** On screen: "News" for Bulletins, "tracked products" for the Catalog, "data sources" for Sources, sentence case. Code, API fields and ADRs keep the CONTEXT.md terms.
- **Tab titles:** every page sets its own title in the same form as the server's `<head>` (`<title> | Threat Intel`). The site name and fixed titles live in `@sti/core` (`page-titles.ts`), so the server and the browser cannot drift.
- **Zero-Day ships with its rule stated:** when stage 2 builds the Zero-Day list, the page says in one sentence what puts an Advisory on it (an Admin zero-day label with its proof, ADR-0047's labels), next to the list.

## Considered options

- **Keep ADR-0059's order and shrink the tiles.** Rejected: the list still starts below the first screen on a phone, and the tiles repeat what the sentence says in less space.
- **Keep Geist.** Rejected: Plex has a clearer mono for CVE IDs and versions (distinct 0/O and 1/l), and its tone suits a reference site.
- **Rename the CONTEXT.md terms everywhere.** Rejected: the code, ADRs and API keep one stable vocabulary; only what a visitor reads changes.

## Consequences

`docs/ui-design.md` records the tokens, the planned pages and the visitor-task walkthrough that each later UI stage repeats. The home page test checks that the list comes before Fix this first. Browser tests (`bun run web:e2e`) walk the three tasks and run axe in both themes in CI.
