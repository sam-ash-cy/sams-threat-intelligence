# Package ecosystem pages, a public status page and Atom feeds

Status: Accepted. Moves ADR-0016's Sources directory from `/about` to `/status`. Feeds use ADR-0055's per-IP limiter and ADR-0050's `<head>`.

## Context

Visitors who work with one package registry (npm, PyPI, Maven, ...) have no way to see only its Advisories, though OSV and GHSA records name the ecosystem of every affected package. The Source directory sits at the bottom of `/about`, so "is the data fresh?" means scrolling past the method, and the freshness banner links nowhere useful. Visitors who want new Advisories for a Product must come back to the site: there is no feed.

## Decision

- **`/ecosystems` and `/ecosystems/:name`.** The list is every ecosystem named in stored Advisories' `affected` entries, with its Advisory and exploited counts, from `GET /api/ecosystems` (cached 10 minutes). One ecosystem's page is the usual Advisory list with `ecosystem=<name>`, which `/api/advisories` accepts as a filter. On its own it lists all stored Advisories in that ecosystem, as an advisory-filter Category does, not only matched ones. A name must be an OSV ecosystem name as written (`osvEcosystemNameSchema`); others are not found.
- **`/status` is the public list of Sources.** Grouped by the data each gives, each with its health, last Sync, and its terms folded under "Terms and credit". Health follows `/health/sync` (`judgeSyncHealth`): failing for over a day counts most. `/api/sources` gains `healthy` and each Source's `failingSince`. The page never shows `lastError`, stack traces or anything from the environment. `/about` keeps the method and links to `/status`; the footer and freshness banner link there too.
- **Atom feeds** at `/feeds/products/<slug>.atom`, `/feeds/vendors/<slug>.atom` and `/feeds/exploited.atom`: the 50 newest Advisories, the exploited feed by the date they became known exploited. Every text is XML-escaped with control characters removed. The `pages` per-IP limiter applies, answers are cached 5 minutes, and an unknown slug is a 404. Product, Vendor and exploited pages carry `<link rel="alternate" type="application/atom+xml">`; Product and Vendor pages show a "Feed" link.
- `/ecosystems`, `/ecosystems/:name` and `/status` get server `<head>`s; `/ecosystems` and `/status` are in the sitemap.

## Considered options

- **RSS 2.0.** Rejected: Atom has one date format and a required unique ID per entry; every feed reader reads it.
- **Feeds under `/api`.** Rejected: `/api` answers JSON for the website; feeds are public documents with their own cache rule.
- **Ecosystem as a Category kind.** Rejected: ecosystems come from the data, not the Catalog, and need no Admin work.

## Consequences

Feed readers poll; the per-IP limit and 5-minute cache bound the cost. A new ecosystem appears in the list after its first Advisory is stored.
