# Vendor advisories through one CSAF adapter and an MSRC adapter

Status: Accepted as the approach. Each provider is verified (endpoint, rate limits, fields, terms) when it is added, with recorded fixtures (ADR-0021). Follows the route ladder of ADR-0006.

## Context

The brief asks for vendor patches and advisories. OSV already carries Debian, Ubuntu, Red Hat, SUSE, Alpine and Android (`docs/research/category-source-coverage.md`), and Apple's and VMware's CVEs arrive through the CVE List. What is missing is mostly network, ICS and Microsoft products, where vendors publish CSAF 2.0 (Cisco, Siemens, CISA ICS) or, for Microsoft, the MSRC CVRF API. Writing one adapter per vendor would repeat the same work.

## Decision

- **One generic CSAF Source adapter, one Source per provider.** A provider is configured in code with its `provider-metadata.json` URL, its allowed hosts and its `terms` (ADR-0043). The Sync reads the provider's `changes.csv` (or ROLIE feed) since its cursor and fetches only changed documents, as the CVE List reader reads deltas (ADR-0024).
- **What a CSAF document gives:**
  - each `vulnerabilities[].cve` becomes a draft merged by Alias (ADR-0007);
  - Products are matched through `product_identification_helper` CPEs and purls, so the existing exact tier applies (ADR-0005); bare product names give no Match;
  - `remediations` (vendor fix, workaround, mitigation, with URLs and product IDs) are read at page time, like references (ADR-0033), and shown as the vendor's fix for that Advisory;
  - CVSS scores are kept on the Source Record and shown; they do not change severity precedence (ADR-0007) unless a later ADR says so.
- **Start with providers OSV lacks:** Cisco, Siemens and CISA ICS. Red Hat and SUSE CSAF only if they add something OSV does not (remediations, product names).
- **MSRC** gets its own adapter for the CVRF API's monthly documents: one request for the update list, then only new or changed months.
- **Matches on** (ADR-0034): `cpe` and `package` for CSAF; for MSRC, a new `msrc-product` Identifier: MSRC's CVRF names products by `FullProductName` only, with no CPEs, so the Catalog gives each Microsoft Product the exact MSRC names that mean it, compared after the same normalising as the name tier (ADR-0005). Check the CVRF format when building; until a Product has such an Identifier, Coverage does not list MSRC for it.

## Considered options

- **A scraper per vendor.** Rejected (ADR-0006): fragile, and the structured formats exist.
- **Vendor RSS feeds only.** Kept for announcements as Bulletins, but they carry no affected products or fixes.
- **Wait for OSV to carry them.** It may never carry vendor appliances.

## Consequences

- Each provider is a small configuration change plus fixtures, not a new adapter.
- CSAF documents are large: the runner's response-size limit applies per document, and a provider with too large a backlog starts from a recent window, as NVD does (ADR-0025).

## Security

CSAF is JSON, validated with zod for the fields read; unknown fields are ignored. Hosts are allow-listed per provider; redirects are checked (ADR-0023). Each document's detached OpenPGP signature (`<document>.asc`) must verify against a key from the provider's `public_openpgp_keys`, pinned in code (`csaf-signing-keys.ts`); a document unsigned or failing the check is skipped (roadmap 10c, 2026-12-24).
