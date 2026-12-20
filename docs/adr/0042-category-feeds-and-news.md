# Categories own feeds too; news stays a Bulletin with a headline, link and short excerpt

Status: Accepted. Refines ADR-0012 (a feed belonged only to a Product) and ADR-0027 (one Source per feed URL, safe XML). The display limits come from each feed's terms (ADR-0043).

## Context

Feeds today are rows of `product_feeds`, each owned by one Product, and every Bulletin has a non-null `product_id`. News, government alerts and research streams (Cybersecurity News, Government Advisories, Ransomware News) belong to a topic, not to a technology. Republishing outlets' articles is a copyright problem (`docs/research/category-source-coverage.md`, "Legal and licence risks").

## Decision

- **A feed URL is still one Source** (ADR-0027) with one Sync, one cursor and one health status. Its owner is either one Product (as now) or one or more Categories, never both. The Catalog check refuses a URL used both ways, as it already refuses two Products (ADR-0034).
- **New table `category_feeds (category_id, url, publisher, publisher_kind, terms)`**, written by the Catalog import and the Admin editor. `publisher_kind` is `official` (government or CERT), `vendor`, `project`, `research` or `outlet`. **`product_feeds` gains the same `publisher`, `publisher_kind` and `terms` columns** in the same migration, so Product feeds carry terms too (ADR-0043); until a feed's terms are written, it uses the conservative feed default.
- **`bulletins.product_id` becomes nullable.** A Category-feed Bulletin has no Product. A Category shows the Bulletins of its feed Sources by joining `category_feeds` to the Source, so one stored item serves every Category that uses the feed, with no copy per Category.
- **What is stored:** title, link, date, publisher (from our configuration, not the feed) and the feed's own summary as plain text, capped at 500 characters. **What is shown** depends on the feed's terms (ADR-0043): the excerpt (up to 280 characters) only when permitted, otherwise title, publisher, date and link. Full articles and outlet images are never stored or shown; the Category icon stands in for an image.
- **Duplicates:**
  - The same item in two feeds is shown once, keyed by its link with tracking parameters (`utm_*`, `fbclid`) and the fragment removed.
  - Stories about the same CVE are gathered on that Advisory's page and under its card, using the Alias links Bulletins already have (ADR-0012). No fuzzy "same story" detection yet; that can come with AI (ADR-0053).
- **Links to Products** from news come only from Aliases now; Product-name extraction waits for a reviewed method (ADR-0053).
- **Labels:** each Bulletin shows its publisher kind: "Official" for government and CERT feeds, "Vendor", or "Reported by {publisher}". A "Breaking" strip on the home page shows only `official` and `vendor` items from the last 24 hours.
- **Official sources first:** CISA, national CERTs and vendor PSIRT feeds are added before any outlet, and an outlet only after its terms are read (ADR-0043).

## Considered options

- **Treat a news topic as a Product.** Rejected: a topic is not a technology being watched, and it would pollute Product search and Coverage.
- **One Source per Category per URL.** Rejected: the same URL fetched and stored once per Category.
- **A `bulletin_categories` table.** Not needed: the Category reaches Bulletins through its feeds. Revisit if AI classification (ADR-0053) files items from shared feeds into Categories.
- **Keyword slices of shared feeds** ("items mentioning ransomware"). Deferred: noisy without review.
- **A separate news pipeline.** Rejected: the feed reader, safe XML and Sync runner already do the work.

## Migration and compatibility

One migration adds `category_feeds` and drops `NOT NULL` from `bulletins.product_id`. Existing Bulletins keep their Product. `GET /api/bulletins` already filters by `category` through the Category's Products. It now returns the union of those Product Bulletins and the Bulletins of the Category's own feeds, so the query left-joins `products`. Each Bulletin's `product` becomes nullable in the API contract, and `BulletinRow` shows the publisher instead of a Product when it is null. Responses for Product Bulletins are otherwise unchanged; contract and row tests cover a Bulletin with no Product.

## Security

Feed text stays untrusted: safe XML with entities off, HTML stripped, http(s) links only, size limits and allow-listed hosts (ADR-0022, ADR-0023, ADR-0027). Publisher names and attribution come from our configuration.
