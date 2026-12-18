# Match Advisories to Products by Identifier; keywords are a last resort

Each Product carries one or more **Identifiers**: a CPE (used by NVD), a package as ecosystem plus name (OSV, GitHub Advisories, Packagist), a WordPress plugin or theme slug (Wordfence), or a GitHub repository (repository advisories and releases). An Advisory matches a Product when they share an Identifier. Keywords are allowed only for a Product with no Identifier, and keyword Matches are stored and shown as low confidence.

The reason is noise. Tested against NVD on 2026-12-18, the keyword "wordpress" returned 24,044 CVEs, while the WordPress core CPE returned 585. Keyword matching would bury the dashboard in results for unrelated plugins and pages that merely mention the word.

## Consequences

Adding a Product means finding its Identifier. The "add Product" screen should help by looking it up, for example through NVD's CPE search or a package-name search, rather than asking for it from memory.
