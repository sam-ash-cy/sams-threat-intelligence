# One Advisory per vulnerability, merged by Alias, with raw records kept

The same vulnerability arrives from several Sources under different IDs (a CVE from NVD and the CVE List, a GHSA from GitHub, a PKSA from Packagist, a UUID from Wordfence). Every fetched item is first stored as a **Source Record** holding the raw payload. Records that share an Alias are then merged into one **Advisory**, which is displayed under its CVE ID when it has one.

## Merge rules

- Merge only on fields that mean "same vulnerability": OSV `aliases`, GitHub `identifiers` and `cve_id`, Packagist `cve` and `remoteId`, Wordfence `cve`. Never merge on OSV `related`, which points to _different_ vulnerabilities.
- If a merge would join two different CVE IDs, do not merge. Flag it on the Admin page instead, because two CVEs are almost never one vulnerability.

## When Sources disagree

- **Severity:** take the CVSS score from the CVE record itself, filed by the vendor or researcher, which is available immediately. If it has none, use NVD's score, then GitHub's, then Wordfence's. Prefer CVSS 4.0 over 3.x when both exist. The label comes from the score's standard band (Critical 9.0+, High 7.0+, Medium 4.0+, Low under 4.0), or is "Unscored". All scores stay visible on the Advisory page.
- **Title:** GitHub's summary, then Wordfence's title, then the first sentence of the description.
- **Exploited:** only from CISA KEV.

Keeping the raw Source Records means a bug in merging or matching can be fixed by rebuilding Advisories from the database, without fetching everything again. That matters because NVD allows only 5 requests per 30 seconds without a key.

## Security

Raw Source Records are stored as data (JSONB) and only ever shown as escaped text. A suspicious merge is flagged for the Admin rather than trusted, which also limits what one compromised Source can change. See ADR-0022.
