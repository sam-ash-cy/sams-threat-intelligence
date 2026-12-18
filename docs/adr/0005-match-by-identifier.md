# Match Advisories to Products by Identifier, in three tiers of confidence

Each Product carries one or more **Identifiers**. An Advisory matches a Product when they share one, and every Match records which tier it came from:

1. **Exact.** A package as ecosystem plus name (OSV, GitHub Advisories, Packagist), a CPE (NVD), a WordPress plugin or theme slug, or a GitHub repository. A WordPress slug can come from Wordfence data, or from the reference links in the CVE record (`plugins.trac.wordpress.org/browser/<slug>/` or `wordpress.org/plugins/<slug>/`).
2. **Name.** The vendor and product names written in the official CVE record by whoever filed it, compared after normalising case, spacing and punctuation, for example `PHP Group / PHP` or `Drupal / Drupal core`. A Product can list several name pairs. Names must be equal, never contained in each other: "Royal Addons for Elementor" must not match Elementor.
3. **Keyword.** Only for a Product with no other Identifier. Shown as a possible match, and hidden unless the visitor asks for possible matches.

## Why not rely on CPEs alone

NVD adds CPEs to few new CVEs. Of the 500 most recent CVEs NVD published between 4 and 11 December 2026, only 30 (6%) had CPEs; 298 were marked "Deferred". Every one of 15 sampled CVE records without CPEs did name a vendor and product, so the Name tier catches what CPEs miss. Keywords are kept last because they are noisy: the keyword "wordpress" returns 24,044 NVD CVEs, mostly for other Products.

## Consequences

- Adding a Product means finding its Identifiers. The add and suggest screens look them up (NVD's CPE search, package names, CVE vendor and product names) instead of asking from memory.
- Vendors spell names inconsistently. The Admin page lists recent CVEs that matched no Product but whose names come close to one, so missing name pairs get added.

## Security

The Identifier lookups on the add and suggest screens call fixed endpoints with the typed text as an encoded parameter; Visitor input never becomes a URL the server fetches (SSRF, ADR-0022).
