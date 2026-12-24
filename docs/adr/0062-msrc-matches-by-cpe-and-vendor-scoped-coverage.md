# MSRC matches by the CPEs its CVRF documents carry; vendor Sources cover only their own Products

Status: Accepted, pending the owner's review. Supersedes ADR-0046's `msrc-product` Identifier; refines ADR-0034.

## Context

ADR-0046 planned a new `msrc-product` Identifier because MSRC's CVRF named products by `FullProductName` only, and asked for the format to be checked when the adapter was built. On 2026-12-24 every `FullProductName` in the December 2026 document (540 of 540) carried a CPE 2.3 name, such as `cpe:2.3:o:microsoft:windows_server_2012:...`.

Coverage (ADR-0034) lists every Source whose `matchesOn` includes a kind of the Product's Identifiers. A vendor's own Source (MSRC, Siemens ProductCERT) matching on `cpe` would then claim to cover every Product with a CPE, PHP included.

## Decision

- **MSRC matches on `cpe`**, through the existing exact tier (ADR-0005). No `msrc-product` Identifier kind, no Catalog change, no migration. If MSRC drops the CPEs, ADR-0046's plan comes back.
- **A Source may list `coverageCpeVendors`.** It then covers a Product only through a CPE naming one of those CPE vendors; other Identifier kinds do not count. MSRC lists `microsoft`, Siemens `siemens`. CISA ICS republishes many vendors' advisories, so it lists none and Coverage shows it for no Product. Matching itself is unchanged.
- **CISA ICS stays at no vendors** (roadmap 10d, checked 2026-12-24): none of its 39 latest documents carries a CPE or purl, so it can Match no Product of its own, and listing vendors would claim Coverage it cannot give. Revisit when its documents carry CPEs; then list the CPE vendors they name.

## Consequences

- Microsoft Products in the Catalog need a `cpe:2.3:*:microsoft:*` Identifier to be matched and covered by MSRC.
- Siemens and CISA CSAF documents read so far name products without CPEs or purls, so they add descriptions, scores and links to Advisories found by other Sources, but rarely a Match of their own.
