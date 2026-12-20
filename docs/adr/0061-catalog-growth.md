# Grow the Catalog to thousands of Products, by domain, each with real Identifiers

Status: Accepted. Builds on the Catalog in the database (ADR-0036), Vendors (ADR-0060), the taxonomy (ADR-0040) and Coverage (ADR-0034).

## Context

The site is designed for thousands of Products, with bulk Syncs (ADR-0037) that already store every CVE, OSV and Wordfence record. The Catalog holds 9 Products in 4 Categories. Advisories pile up unmatched, most Category pages would be empty, and the Product page, the core of the site (ADR-0038), exists for almost nothing. The owner wants broad coverage: major vendors, programming languages, software, applications, infrastructure, cloud and security products.

## Decision

### One rule for every Product added

A Product enters the Catalog only with **at least one exact or name Identifier** (ADR-0005): a package, CPE, WordPress slug, GitHub repository or CVE vendor and product pair, checked against real data (the CPE dictionary, the registry, a recent CVE record). **Keyword-only Products are not bulk-added**: they give only possible Matches and would flood lists with noise. Each Product also gets its Vendor (ADR-0060), a short `description` written by us and its official `website` (new `products` columns in the Vendors migration, Catalog-only text, never Source data), its Categories in the taxonomy, and its feeds and `endoflife-date` Identifier where they exist (ADR-0045).

### Domain files, imported by `catalog:load`

The Catalog grows as reviewable files in `catalog/`, one per domain, each imported with the existing `catalog:load` (ADR-0036), which finds Products by slug or Identifiers, so a re-import updates instead of duplicating.

| File                              | Covers                                                                                                                     | Rough target                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `vendors.yaml`                    | Major vendors across every domain below                                                                                    | 300                                   |
| `languages-and-runtimes.yaml`     | PHP, Python, Node.js, Java, Go, Rust, .NET, Ruby, Perl, Swift, Kotlin…                                                     | 40                                    |
| `operating-systems.yaml`          | Windows, macOS, iOS, Android, major Linux distributions, BSDs, ChromeOS                                                    | 40                                    |
| `databases-and-data.yaml`         | PostgreSQL, MySQL, MariaDB, SQL Server, Oracle, MongoDB, Redis, Elasticsearch, Kafka…                                      | 50                                    |
| `web-servers-and-proxies.yaml`    | Apache httpd, nginx, IIS, Tomcat, HAProxy, Envoy, Traefik…                                                                 | 30                                    |
| `frameworks-and-libraries.yaml`   | Web, mobile and backend frameworks; widely used libraries (OpenSSL, log4j, libcurl)                                        | 200                                   |
| `packages-by-ecosystem.yaml`      | The most-used packages of npm, PyPI, Maven, Packagist, crates.io, Go, NuGet, RubyGems                                      | 800 (about 100 each)                  |
| `cms-and-web-apps.yaml`           | WordPress, Drupal, Joomla, Magento, Confluence, Jira, GitLab, Jenkins… and the most-installed WordPress plugins and themes | 300                                   |
| `browsers-and-desktop.yaml`       | Chrome, Firefox, Safari, Edge, Office, Adobe, Zoom, Slack, Teams…                                                          | 60                                    |
| `cloud-and-containers.yaml`       | Kubernetes, Docker, containerd, Helm, Terraform, major AWS, Azure and Google Cloud products with Identifiers               | 80                                    |
| `network-and-infrastructure.yaml` | Cisco IOS and ASA, FortiOS, PAN-OS, Junos, Ivanti, Citrix, F5, SonicWall, VMware ESXi and vCenter…                         | 100                                   |
| `security-products.yaml`          | EDR, firewalls, VPNs, SIEM, identity (Okta, Entra ID, Keycloak), scanners (OpenVAS, Nuclei)                                | 100                                   |
| `iot-and-industrial.yaml`         | Routers, NAS, cameras, PLC and SCADA vendors' products with CPEs                                                           | 80                                    |
| **Total**                         |                                                                                                                            | **about 2,000 Products, 300 Vendors** |

Targets are aims, not quotas: a Product without a verified Identifier waits.

### How the lists are made

- **endoflife.date's product list** seeds languages, operating systems, databases and many applications, with the CPEs and purls it publishes where present (verified, then recorded with its terms, ADR-0043).
- **Package popularity** for `packages-by-ecosystem.yaml` comes from a public download-count source chosen and recorded in the PR with its terms. It is used once, to write the file, never synced.
- **KEV and recent CVE data** pick the network, security and infrastructure products that actually get advisories: the vendors and products most often in KEV come first.
- **`bun run catalog:gaps`** (ADR-0060) finds CVEs from known Vendors that matched nothing, which feeds the next file.
- A script may draft entries, but every file is reviewed before import, and its PR states how many Products it adds and which Identifiers were verified.

### Checks

- An import test runs every domain file against an empty database and against the previous files, and fails on duplicate slugs, shared Identifiers (ADR-0036), Products without an exact or name Identifier, unknown Vendors or Categories.
- After each file merges, the PR reports the Match change: Advisories newly matched, by tier, and any Product with an implausible number of Matches, which usually means a too-broad Identifier.

## Considered options

- **Create a Product for every CPE product or CVE vendor-product pair.** Rejected: hundreds of thousands of near-duplicates nobody browses, and no curation.
- **Let Visitors' Suggestions grow the Catalog.** Kept for later (ADR-0015), but too slow to reach thousands before launch.
- **Keyword Products for breadth.** Rejected: possible Matches only, and noisy.

## Consequences

- Match and rebuild run over a much larger Catalog; ADR-0035's pending marks and ADR-0028's batches handle it, and each import PR measures the rebuild time.
- Coverage (ADR-0034) shows honestly which new Products no Source can reach.
- WordPress plugins beyond the curated ones stay reachable through Watch-all (ADR-0027) without becoming Products.
