# Feed items are Bulletins, not Advisories

Status: Accepted. Refined by ADR-0042: a feed can also belong to Categories, and such Bulletins have no Product.

Posts from vendor and project feeds (a php.net release, a WordPress security release, a Drupal security announcement) often have no CVE ID and no Identifier, so they fit neither the merge rules (ADR-0007) nor matching (ADR-0005). They are stored as **Bulletins**: a title, link, date and text, attached to the Product whose feed they came from. A feed belongs to one Product, listed with it in the Catalog.

Any CVE, GHSA or other Alias found in a Bulletin's text links it to the matching Advisory, so the php.net post about a release and the CVEs that release fixes point to each other. Bulletins appear beside Advisories in lists, clearly labelled, and never get a severity.

## Considered options

- **Turn every feed item into an Advisory.** Rejected: most releases and news posts are not vulnerabilities, and an Advisory with no ID, severity or affected versions would weaken every list it appears in.
- **Leave feeds out.** Rejected: vendor posts are often the first and clearest word on a release, and reading them was the original reason for this project.

## Security

Feed items are untrusted: HTML is stripped to plain text before storing, links are shown only if they are http(s), and feed XML is parsed with entities off. See ADR-0022.
