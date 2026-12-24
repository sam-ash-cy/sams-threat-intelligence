# The sitemap also lists Vendors and threat profiles

Status: Accepted. Extends ADR-0050's sitemap list and `lastmod` rule.

## Context

ADR-0050 lists Products, Categories and Advisories in `/sitemap.xml`. Vendor pages (ADR-0060) and threat profile pages (ADR-0052) came later and need to be found too.

## Decision

- `/sitemap.xml` indexes Products, Vendors, active Categories, Advisories and threat profiles, in pages of up to 50,000 URLs, cached until the next Sync.
- `lastmod` comes from `updated_at`. A threat profile's is its Source's modified time, left out when the Source gives none.
