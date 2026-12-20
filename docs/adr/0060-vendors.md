# Vendors are curated records that own Products

Status: Accepted. Extends the Catalog (ADR-0004, ADR-0036) and the Product page (ADR-0059). Matching stays per Product (ADR-0005).

## Context

Visitors think in vendors as much as in Products: "everything Cisco", "Microsoft this month", "which Fortinet products are exploited". The Product page plans to show a vendor (ADR-0059), and the research suggests following a vendor (`docs/research/competitors-and-positioning.md`, item 20), but nothing in the model holds one. CVE records and CPEs name tens of thousands of vendors, spelled inconsistently.

## Decision

- **A Vendor is a curated record:** `vendors (id, slug, name, description, website, security_url)`. The Admin and the Catalog files create them; nothing creates a Vendor from Source data.
- **A Product has at most one Vendor** (`products.vendor_id`, nullable). Open-source projects without a company use their project or foundation (the PHP Group, the Apache Software Foundation), or none.
- **Vendor names in outside systems** go in `vendor_names (vendor_id, kind, value)`, with kinds `cpe-vendor` (the vendor part of a CPE, such as `microsoft`) and `cve-vendor` (the vendor as written in CVE records). They are **not used to match Advisories**: a vendor name alone says nothing about which product is affected (ADR-0005).
- **They find missing Products instead.** The Admin's review queue (ADR-0051) lists recent CVEs whose CPE or CVE vendor belongs to a known Vendor but which matched none of its Products, so the Admin can add the Product or an Identifier. Until the Admin area exists, `bun run catalog:gaps` prints the same list.
- **A Vendor page** (`/vendors/:slug`): description, website and security page links, its Products, Fix this first across them (ADR-0047), recent Advisories and Bulletins, and its Coverage summary. Vendor security feeds (PSIRT RSS, CSAF, ADR-0046) are listed on the page through its Products.
- **Following a Vendor** stays in the browser (ADR-0015): it is stored as a vendor slug and means "every Product of this Vendor", including Products added later. The Following export gains a `vendors` list; old exports still import.
- **Search** returns Vendors as their own group (ADR-0048); the "Security Vendors" section (ADR-0040) lists security Vendors' Products and links to Vendor pages.
- **Catalog files** gain a top-level `vendors:` list and a `vendor:` key on Products (slug); `catalog:export` writes both.

## Considered options

- **Vendor as a Category.** Rejected: a Category groups by topic, and a Vendor has its own facts (website, security page, names in CPE and CVE data).
- **Create Vendors automatically from CPE and CVE data.** Rejected: thousands of misspelt, one-off names; only curated Vendors get pages.
- **Match Advisories by vendor name.** Rejected: it would claim every Product of a vendor is affected.
- **Several Vendors per Product.** Not needed yet; acquisitions keep the current owner, with the old name in `vendor_names`.

## Migration and compatibility

One migration (the next free number when it merges) adds `vendors`, `vendor_names`, `products.vendor_id`, and `products.description` and `products.website` (ADR-0061). Existing Products have no Vendor until a Catalog file gives one. `GET /api/products/:slug` adds `vendor`; new routes `GET /api/vendors` and `GET /api/vendors/:slug`; the names-by-slug route (ADR-0032) accepts vendor slugs.

## Security

Websites and security pages must be https (ADR-0022). Vendor text comes only from the Catalog, never from Source data. Vendor slugs in Following are validated and capped like Product slugs (ADR-0032).
