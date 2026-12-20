# Category and Source coverage

Research for the owner's requested taxonomy ([requested-categories.md](requested-categories.md)) and brief ([platform-brief.md](platform-brief.md)). Researched 2026-12-20. **No decisions are made here:** decisions go in ADRs.

How it was checked:

- **Primary sources first:** official docs, terms and licence pages, and the feeds and APIs themselves.
- **Every feed and API URL below** was requested on 2026-12-20. "Responds" means it answered HTTP 200 or 206, or a redirect to its new home.
- **Anything marked _unverified_** came only from a secondary source, or its terms could not be read.

## Summary

- **The site already covers most of the data behind groups 1 and 2, vulnerabilities and patches.**
  - OSV alone carries advisories for 40+ ecosystems, Linux distributions included: Debian, Ubuntu, Red Hat, SUSE, Alpine, Android, WordPress, Go, crates.io, npm, PyPI, Packagist, Maven and NuGet ([OSV ecosystems list](https://storage.googleapis.com/osv-vulnerabilities/ecosystems.txt)).
  - Add CVE List, NVD, GitHub Advisories, KEV and Wordfence, and "programming languages with their patches" and "popular software" become mostly **Catalog work**, not new Sources.
- **Most of the ~800 requested categories are topics, not Products.**
  - Examples: "SQL Injection", "Ransomware News", "NIST CSF", "Bug Bounty Programs".
  - They split into four kinds, below. Only kind A is what the site does today.
- **The cheapest big wins are:**
  1. **Weakness categories from CWE.** A CWE is a standard weakness type, and CVE records already carry them, so about 40 requested categories come free once the CWE field is stored and mapped.
  2. **EPSS**, the daily score of how likely a CVE is to be exploited, for "Exploit Maturity" and "Vulnerability Exploitability".
  3. **endoflife.date**, for EOL and end-of-support status and the latest versions.
  4. **Generic RSS for news.** The adapter already exists for Product feeds (ADR-0027). It needs feeds owned by a Category, not only a Product.
- **Threat intel (actors, malware, IoCs) is a new domain.**
  - The free, open-licensed core is MITRE ATT&CK (STIX), MISP galaxies (CC0/BSD) and CISA advisories.
  - Many popular threat feeds are **non-commercial or ask for permission**: AlienVault OTX, Malpedia, parts of abuse.ch, ransomware.live and SANS ISC. They are risky for a public site.
- **News is a legal problem, not a technical one.** Show headline, link, date and a short excerpt only, never the full article, and re-read each publisher's terms before launch. BleepingComputer's user agreement limits storing its content to personal, non-commercial use ([user agreement](https://www.bleepingcomputer.com/user-agreement/)).
- **Some requested categories have no legitimate free data source**:
  - dark-web marketplaces, forums and leaked credentials (group 22);
  - social media intelligence;
  - exposed-database and attack-surface scanning, where Shodan and Censys are paid;
  - cyber insurance and market intelligence.
  These can only be editorial or directory pages.

## The four kinds of Category

Today a Category is a flat label over Products (ADR-0004). An Advisory shows in a Category when it Matches one of its Products (ADR-0005), and Bulletins come from a Product's own feeds (ADR-0012). The requested taxonomy needs three more ways to fill a Category.

### A. Product-backed (what exists)

The Category lists Products, and Advisories and Bulletins arrive through Identifier Matches and Product feeds.

- **Fits:**
  - Group 2: Microsoft, Linux, Apple, Android, iOS, macOS, browser, database and cloud updates.
  - Group 6: operating systems, languages, frameworks, libraries, databases, web servers, IDEs, package managers, container platforms and SaaS.
  - Group 8: AWS, Azure, GCP, Oracle Cloud, IBM Cloud, Kubernetes and Docker.
  - The vendor-named parts of group 7 (firewalls, VPNs, routers), group 14 (routers, NAS, printers, PLC vendors), group 18 (security vendors' own products) and group 21 (Exchange, Microsoft 365, Teams, Slack).
  - The extra "Browser Intelligence", "Hardware Lifecycle" and "Security Product Lifecycle" categories.
- **Needs:** many Products with good Identifiers (S9a bulk import), and EOL and release data per Product (endoflife.date, GitHub Releases, package registries).

### B. Derived from Advisory fields

The Category is a saved filter over every Advisory, not a list of Products.

- **CWE → weakness type:** SQL Injection (CWE-89), XSS (79), CSRF (352), SSRF (918), Path Traversal (22), Command Injection (77/78), Deserialization (502), Buffer Overflow (119/120/787), Auth Bypass (287/306), DoS (400), Memory Corruption (416/787), Privilege Escalation (269), and so on. CWE also groups weaknesses into views such as the CWE Top 25. The data is a free XML/CSV download ([CWE downloads](https://cwe.mitre.org/data/downloads.html), [terms of use](https://cwe.mitre.org/about/termsofuse.html)). CVE records carry CWE IDs in `problemTypes`, and NVD and CISA Vulnrichment add more ([Vulnrichment](https://github.com/cisagov/vulnrichment)).
- **CAPEC → attack pattern**, linked to CWE in its XML ([CAPEC](https://capec.mitre.org/data/downloads.html)).
- **KEV → "Known Exploited", "Zero-Day Exploits" (proxy)**: exists today.
- **EPSS → "Exploit Maturity", "Vulnerability Exploitability"**: one probability per CVE per day.
- **CVSS → "Critical", "High"** and the severity bands: exists today.
- **CVSS attack vector or CWE → "Remote Code Execution", "Local Privilege Escalation"**: _rule needs design_. RCE has no single CWE, so it needs a rule such as network vector plus code-execution impact, or keywords.
- **Fits:** most of group 1, and parts of groups 10 and 13: OWASP Top 10, input validation, session management and dependency vulnerabilities.
- **"Zero-day"** has no field in any source. KEV entries whose exploitation began before a fix is the closest honest proxy, and it needs an explicit, documented rule. Don't label anything "zero-day" without one.

### C. Feed-backed (news and research)

The Category owns RSS or Atom feeds, or a slice of shared feeds chosen by keywords. Its items are news items: a headline, link, date and short excerpt, like a Bulletin, but owned by a Category instead of a Product.

- **Fits:** groups 5, 16 (breach news) and 25, the news halves of groups 3, 9, 19 and 24, and group 15 (tool releases, conferences, research).
- **Needs:**
  - a Category-owned feed, or a keyword tag over shared feeds (a new ADR beside ADR-0012 and ADR-0027);
  - de-duplication across outlets;
  - optional AI classification (see the brief comparison).

### D. Directory or reference only

A curated page with a description, links and related Categories, and no live data.

- **Fits:**
  - Group 19 (standards: NIST CSF, ISO 27001, PCI DSS, GDPR, NIS2, DORA, CRA);
  - group 26 (tool directory);
  - group 27 (education);
  - the concept categories in groups 7, 11 and 17 (SASE, Zero Trust, Forensic Tools, Symmetric Encryption);
  - the dark-web and OSINT topics with no lawful free feed.
- A directory page can still show live data when its tools are also Products. For example, "Vulnerability Scanners" can list OpenVAS and Nuclei as Products with their advisories and releases.

### Hierarchy

The brief wants parent and child Categories with nesting. ADR-0004 says Categories are flat. That needs a new ADR to supersede it, best built on top of S9a's database Catalog. See [brief-vs-current-plan.md](brief-vs-current-plan.md).

## Source catalogue

Columns are compressed to keep the catalogue readable:

- **Auth:** keyless, free key or paid.
- **Fit:**
  - "have" means already built;
  - "adapter" means a new Source adapter;
  - "feed" means it works with the generic feed reader;
  - "Product feed" means it already works as a feed on a Product;
  - "lookup" means it is read for one item on request, not synced;
  - "reference" means it is loaded once or now and then;
  - "no" means not feasible now.
- **Licence:** the reuse terms that matter for a public site.

### Vulnerabilities and weaknesses

| Source | Feeds categories | Format | Auth | Limits | Licence / reuse | Fit |
|---|---|---|---|---|---|---|
| [CVE List](https://github.com/CVEProject/cvelistV5) | 1, all CVE-backed | JSON (git, hourly deltas) | keyless | none stated for git | CVE terms: keep the copyright notice ([terms](https://www.cve.org/Legal/TermsOfUse)) | have |
| [NVD API 2.0](https://nvd.nist.gov/developers/start-here) | 1 (CVSS, CPE, CWE) | JSON | optional key | 5 requests per rolling 30 s without a key, 50 with one ([start here](https://nvd.nist.gov/developers/start-here)) | "uses the NVD API but is not endorsed" notice ([terms](https://nvd.nist.gov/developers/terms-of-use)) | have |
| [OSV](https://google.github.io/osv.dev/data/) | 1, 2, 6 (40+ ecosystems, distros) | JSON API + GCS bulk dump | keyless | not stated | **Licence per upstream:** GitHub CC-BY 4.0, RustSec CC0, Debian CC-BY 4.0, Red Hat CC-BY 4.0, SUSE CC-BY 4.0, **Ubuntu CC-BY-SA 4.0**, **Chainguard CC-BY-NC-ND** ([data page](https://google.github.io/osv.dev/data/)) | have |
| [GitHub Advisories](https://docs.github.com/en/rest/security-advisories/global-advisories) | 1, 6 | REST JSON | optional token | 60 requests an hour without one (checked from the `x-ratelimit-limit` header) | CC-BY 4.0 (ADR-0014) | have |
| [CISA KEV](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) | 1, "Exploited" | JSON/CSV | keyless | one file | CC0 ([kev-data](https://github.com/cisagov/kev-data)) | have |
| [EPSS (FIRST)](https://www.first.org/epss/) | 1: exploitability, exploit maturity | API + daily CSV | keyless | use the daily CSV for bulk, not the API (_secondary source_) | Free, attribution requested ([EPSS](https://www.first.org/epss/), [API](https://api.first.org/epss)). _Licence for commercial use is unclear: confirm with FIRST._ | adapter |
| [CWE](https://cwe.mitre.org/data/downloads.html) | 1, 13: weakness types | XML/CSV | keyless | download | Free, keep the MITRE notice ([terms](https://cwe.mitre.org/about/termsofuse.html)) | reference |
| [CAPEC](https://capec.mitre.org/data/downloads.html) | 1, 3: attack patterns | XML | keyless | download | Free, keep the notice ([terms](https://capec.mitre.org/about/termsofuse.html)) | reference |
| [CISA Vulnrichment](https://github.com/cisagov/vulnrichment) | 1: CWE, CVSS, SSVC, KEV on new CVEs | JSON, inside CVE records (ADP) | keyless | git | Arrives within the CVE List | have, via CVE List; fields not yet read |
| [CERT/CC Vulnerability Notes](https://kb.cert.org/vuls/) | 1, 14 | Atom feed (responds) | keyless | feed | _Terms not checked_ | feed |
| [VulnCheck KEV](https://docs.vulncheck.com/community/vulncheck-kev) | 1: exploited beyond CISA's list | API (community account) | free key | not checked | Free, **"prominent attribution"** required ([FAQ](https://docs.vulncheck.com/community/vulncheck-kev/faq)) | adapter, optional |

### Vendor patches and advisories (group 2)

| Source | Format | Auth | Licence / reuse | Fit |
|---|---|---|---|---|
| [Microsoft MSRC CVRF API](https://api.msrc.microsoft.com/cvrf/v3.0/updates) (Patch Tuesday) | CVRF JSON per month (responds keyless) | keyless | _Terms not checked_ | adapter. Monthly releases give "Windows Patch Tuesday" directly |
| Apple security releases ([page](https://support.apple.com/en-us/100100)) | HTML only, no feed found | — | Scraping only (ADR-0006, Route 4) | Apple's CVEs already arrive through the CVE List (Apple is a CNA, an organisation allowed to publish CVEs), so show those under Apple Products instead of scraping |
| Android bulletins ([page](https://source.android.com/docs/security/bulletin)) | HTML; **also in OSV** as `Android` | keyless | via OSV | have (OSV) |
| Chrome releases ([blog Atom](https://chromereleases.googleblog.com/)) | Atom (responds) | keyless | _Terms not checked_ | feed. Chromium is also in OSV as `V8 / Chromium` |
| Mozilla advisories ([page](https://www.mozilla.org/en-US/security/advisories/)) | HTML; YAML in [mozilla/foundation-security-advisories](https://github.com/mozilla/foundation-security-advisories) | keyless | _Licence not checked_ | adapter (git YAML) or CVE List |
| Ubuntu USN ([notices.json](https://ubuntu.com/security/notices.json)) | JSON (responds); in OSV | keyless | CC-BY-SA 4.0 in OSV: **share-alike** | have (OSV), but check share-alike before showing full text |
| Debian DSA/DLA ([tracker JSON](https://security-tracker.debian.org/tracker/data/json)) | JSON (responds); in OSV | keyless | CC-BY 4.0 (OSV page) | have (OSV) |
| Red Hat ([CSAF/VEX](https://security.access.redhat.com/data/csaf/v2/advisories/)) | CSAF 2.0 (responds); in OSV | keyless | CC-BY 4.0, credit Red Hat and link ([security data](https://access.redhat.com/security/data)) | have (OSV) |
| SUSE ([CSAF](https://ftp.suse.com/pub/projects/security/csaf/)) | CSAF (responds); in OSV | keyless | CC-BY 4.0 | have (OSV) |
| Cisco PSIRT ([openVuln API](https://developer.cisco.com/docs/psirt/)) | REST JSON; also an [RSS feed](https://sec.cloudapps.cisco.com/security/center/psirtrss20/CiscoSecurityAdvisory.xml) (responds) | free key, OAuth client credentials ([auth](https://developer.cisco.com/docs/psirt/authentication/)) | 5 per second, 30 per minute, 5,000 per day ([limits](https://developer.cisco.com/docs/psirt/browsing-sorting-filterting-and-rate-limits)) | feed now, adapter later |
| Fortinet PSIRT ([RSS](https://www.fortiguard.com/rss/ir.xml)) | RSS (redirects, responds) | keyless | _Terms not checked_ | feed |
| Palo Alto Networks ([RSS](https://security.paloaltonetworks.com/rss.xml)) | RSS (responds); CSAF also published | keyless | _Terms not checked_ | feed |
| Oracle Critical Patch Updates ([RSS](https://www.oracle.com/ocom/groups/public/@otn/documents/webcontent/rss-otn-sec.xml)) | RSS (responds), quarterly | keyless | _Terms not checked_ | feed |
| VMware/Broadcom ([advisories](https://www.broadcom.com/support/vmware-security-advisories)) | HTML (responds) | — | _No feed found_ | CVE List (VMware is a CNA) |
| AWS security bulletins ([RSS](https://aws.amazon.com/security/security-bulletins/rss/feed/)) | RSS (responds) | keyless | _Terms not checked_ | feed |
| Google Cloud security bulletins ([XML](https://cloud.google.com/feeds/gcp-security-bulletins.xml)) | Atom (redirects) | keyless | _Terms not checked_ | feed |
| Azure | no dedicated security feed found; Azure CVEs come through MSRC | — | — | MSRC adapter |
| CSAF in general ([OASIS CSAF 2.0](https://docs.oasis-open.org/csaf/csaf/v2.0/csaf-v2.0.html)) | Each vendor publishes `provider-metadata.json` | keyless | per vendor | One generic CSAF adapter covers Red Hat, SUSE, Cisco, Siemens, CISA ICS and others: **worth one ADR** |

### Programming languages, ecosystems and software releases (groups 2 and 6)

| Source | What it gives | Auth / limits | Licence | Fit |
|---|---|---|---|---|
| [endoflife.date API v1](https://endoflife.date/docs/api/v1/) | EOL, end of support, latest version for 400+ products (PHP, Python, Node, Java, .NET, Ubuntu, Windows, Kubernetes, Terraform…) | keyless; API in beta, so breaking changes are possible ([repo](https://github.com/endoflife-date/endoflife.date)) | MIT for the project; product descriptions adapted from Wikipedia are CC BY-SA (_secondary source_) | **adapter, high value.** Gives "End-of-Life Software", "Unsupported Software Alerts" and "Software Version Tracking" |
| [GitHub Releases](https://docs.github.com/en/rest/releases) and `releases.atom` | Releases and changelogs for any GitHub project (Terraform, Git, Kubernetes, Docker/moby…) | 60 requests an hour keyless for the API; Atom has no stated limit | Content belongs to each project | have (Product feeds, ADR-0027) |
| [PHP releases feed](https://www.php.net/releases/feed.php) | PHP releases and security fixes | keyless (responds) | — | have (starter Catalog) |
| [Node.js vulnerability feed](https://nodejs.org/en/feed/vulnerability.xml) | Node security releases | keyless (responds) | — | Product feed |
| [Go downloads JSON](https://go.dev/dl/?mode=json) + [Go vulndb](https://vuln.go.dev) | Go releases; Go vulns in OSV | keyless (responds) | Go vulndb CC-BY 4.0 (OSV page) | Product feed + have |
| [.NET release metadata](https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/releases-index.json) | .NET releases, support phase and CVEs fixed per release | keyless (responds) | _Licence not checked_ | adapter or Product feed |
| [Rust blog feed](https://blog.rust-lang.org/feed.xml) + RustSec (in OSV) | Rust releases; crate advisories | keyless | RustSec CC0 | Product feed + have |
| Python: [PSF advisory database](https://github.com/psf/advisory-database) (in OSV) + python.org | CPython CVEs, releases | keyless | CC-BY 4.0 (OSV page) | have (OSV) + feed |
| Java: Oracle CPU feed (above); Maven in OSV/GHSA | Java SE patches, library vulns | keyless | — | feed + have |
| Package registries: [npm](https://registry.npmjs.org/express/latest), [PyPI JSON](https://pypi.org/pypi/requests/json), [Packagist](https://repo.packagist.org/p2/laravel/framework.json), crates.io, Maven Central | Latest version and release date per package | keyless (npm, PyPI and Packagist respond; the Maven search timed out). crates.io's crawler policy asks for a User-Agent with contact details: use the project's public URL, never personal details ([crates.io policies](https://crates.io/policies), _page blocked automated reads: unverified_) | public metadata | lookup (version per Product) |
| [Kubernetes official CVE feed](https://kubernetes.io/docs/reference/issues-security/official-cve-feed/) | Kubernetes CVEs, JSON + RSS | keyless (responds) | — | feed |
| [HashiCorp security (Discourse RSS)](https://discuss.hashicorp.com/c/security/52.rss) | Terraform, Vault, Consul bulletins | keyless (responds) | — | Product feed |
| [WordPress security news](https://wordpress.org/news/category/security/feed/) + Wordfence | Core security releases; plugins | keyless + key | Wordfence terms (ADR-0014) | have |
| Git (git-scm) | Git CVEs are published as GHSA on git/git and in the CVE List | — | — | have, as a Product with Identifiers |

### Threat intelligence and malware (groups 3, 4, 16 and 22)

| Source | Gives | Auth | Licence / reuse | Fit for a public site |
|---|---|---|---|---|
| [MITRE ATT&CK STIX](https://github.com/mitre-attack/attack-stix-data) | Groups (threat actors), software (malware and tools), techniques, campaigns and the links between them | keyless (responds) | Royalty-free incl. commercial, keep MITRE's notice, "MITRE ATT&CK®" on first use, no implied endorsement ([terms](https://attack.mitre.org/resources/legal-and-branding/terms-of-use/)) | **adapter (reference data). The best free base for threat-actor and malware profiles.** |
| [MITRE D3FEND](https://d3fend.mitre.org/) | Defensive techniques mapped to ATT&CK | keyless API (responds) | Own terms ([ToU](https://d3fend.mitre.org/tou)), _not read in full_ | reference, later |
| [MISP galaxy](https://github.com/MISP/misp-galaxy) | Threat actors, ransomware groups, malware, tools, sectors and countries, with aliases | keyless (responds) | CC0 or BSD-2 ([repo](https://github.com/MISP/misp-galaxy)) | **adapter (reference). Fills aliases and the actors ATT&CK lacks.** |
| [Malpedia](https://malpedia.caad.fkie.fraunhofer.de/) | Malware families, actors, YARA rules, reference library | keyless list API (responds); full data needs an invite | **CC BY-NC-SA 3.0: non-commercial** ([ToS](https://malpedia.caad.fkie.fraunhofer.de/usage/tos)) | Link out only, unless the site stays non-commercial |
| abuse.ch [MalwareBazaar](https://bazaar.abuse.ch/api/), [ThreatFox](https://threatfox.abuse.ch/api/), [URLhaus](https://urlhaus.abuse.ch/api/), Feodo | Malware samples and hashes, IoCs, malicious URLs, botnet C2s | **free Auth-Key required**: MalwareBazaar answered 401 keyless, and the old ThreatFox and URLhaus export URLs answered 410 | The ThreatFox FAQ allows free commercial and non-commercial use ([FAQ](https://threatfox.abuse.ch/faq/)). MalwareBazaar says commercial use may need a paid Spamhaus subscription ([API](https://bazaar.abuse.ch/api/)), and Spamhaus is primary licensee ([T&C](https://abuse.ch/terms-and-conditions/)) | adapter for ThreatFox aggregates (counts, families, not raw IoC dumps); confirm the rest |
| [AlienVault OTX](https://otx.alienvault.com/) | Community "pulses" (reports with IoCs) | free key | The EULA says free for **non-commercial** use, and private indicators may not be redistributed ([EULA](https://levelblue.com/terms/otx-eula)) | **Not for a public commercial site** without permission |
| [ransomware.live](https://www.ransomware.live/apidocs) | Ransomware victims and groups from leak sites | free token (the legacy API responds keyless) | Name and link required; **commercial use needs explicit permission** ([T&C](https://ransomware.live/t&c)) | adapter, only with permission or while non-commercial |
| [SANS ISC](https://isc.sans.edu/) | Diaries (RSS), attack trends, port and IP data API | keyless (RSS and API respond) | Creative Commons with attribution, no reselling, commercial use on request ([2025 diary](https://isc.sans.edu/diary/31650)); _exact CC variant unverified_ | feed (diaries: headline and link) |
| [Cisco Talos blog](https://blog.talosintelligence.com/rss/) | Threat research posts | keyless (responds) | publisher copyright | feed (headline, link, excerpt) |
| [CISA advisories](https://www.cisa.gov/cybersecurity-advisories/all.xml) and [ICS advisories](https://www.cisa.gov/cybersecurity-advisories/ics-advisories.xml) | Alerts, joint advisories on actors, ICS advisories | keyless (both respond) | US government work; ICS advisories also published as CSAF ([cisagov/CSAF](https://github.com/cisagov/CSAF)) | feed + CSAF |
| [NCSC UK](https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml) | Alerts, news, reports | keyless (responds) | _Open Government Licence likely, unverified_ | feed |
| CERT-EU, ACSC (cyber.gov.au) | Advisories, alerts | Feed URLs tried (`cert.europa.eu/publications/security-advisories-rss`, `cyber.gov.au/rss/alerts`) timed out | _unverified_ | feed, once the URLs are confirmed |

### News (groups 5 and 25)

All of these responded as RSS or Atom on 2026-12-20. None gives a licence to republish. Show **only the headline, link, date and the feed's own short summary**, credit the outlet, and link to the original. Re-read each outlet's terms before launch: this is a launch-checklist item, as in ADR-0014.

| Outlet | Feed | Notes |
|---|---|---|
| The Hacker News | [feedburner](https://feeds.feedburner.com/TheHackersNews) | brief priority |
| BleepingComputer | [feed](https://www.bleepingcomputer.com/feed/) | user agreement restricts storing content to personal, non-commercial use ([agreement](https://www.bleepingcomputer.com/user-agreement/)): **ask permission or keep to headline + link** |
| Krebs on Security | [feed](https://krebsonsecurity.com/feed/) | |
| The Record | [feed](https://therecord.media/feed/) | |
| The Register (security) | [Atom](https://www.theregister.com/security/headlines.atom) | |
| Ars Technica | [feed](https://feeds.arstechnica.com/arstechnica/index) | tech news |
| TechCrunch, The Verge, Techmeme | [TC](https://techcrunch.com/feed/), [Verge](https://www.theverge.com/rss/index.xml), [Techmeme](https://www.techmeme.com/feed.xml) | tech news (group 25) |
| Hacker News | [Firebase API](https://github.com/HackerNews/API) | keyless; links and titles only |
| SANS ISC, Talos, CISA, NCSC | see the threat-intel table | |

### OSINT (group 12)

| Source | Gives | Auth | Fit |
|---|---|---|---|
| [crt.sh](https://crt.sh/) | Certificate Transparency search | keyless (responds); no SLA, and heavy use strains a free community service | lookup only, on Visitor request, rate-limited. "Certificate Intelligence" |
| [RDAP bootstrap (IANA)](https://data.iana.org/rdap/dns.json) | Domain and IP registration (the successor to WHOIS) | keyless (responds); each registry rate-limits | lookup only |
| Shodan, Censys | Exposed services, attack surface | **paid** | no (or "awaiting API credentials") |
| Dark-web markets and forums, leaked credentials, social media | — | — | **no lawful free source**: directory or editorial pages only |

## Coverage map

**Covered** means the data exists for free today. **Partly** means part of the group is covered, or it needs a new Source. **Gap** means there is no lawful free data, so it gets editorial or directory pages.

| # | Requested group / brief section | Kind | Main sources | Coverage |
|---|---|---|---|---|
| 1 | Vulnerabilities (brief 5, 6, 7) | A+B | CVE List, NVD, OSV, GHSA, KEV, EPSS, CWE, CAPEC | Covered; "zero-day" and "PoC" need rules (exploit references are typed today, ADR-0033) |
| 2 | Patches & advisories (brief 8) | A | OSV distros, MSRC, vendor RSS, CSAF, endoflife.date | Covered, apart from Apple and VMware, which have no feed (their CVEs still arrive through the CVE List) |
| 3 | Cyber threat intelligence (brief 4, 12) | C+reference | ATT&CK, MISP galaxy, CISA, Talos, ISC, news | Partly: profiles yes, live campaign tracking only from news |
| 4 | Malware (brief 10) | reference+C | ATT&CK software, MISP galaxy, ThreatFox aggregates | Partly; sample and hash intel is licence-limited |
| 5 | Cybersecurity news (brief 2) | C | news RSS | Covered (headline + link) |
| 6 | Software & applications (brief 9) | A | Catalog + endoflife.date + Releases + registries | Covered; scale is Catalog work (S9a) |
| 7 | Network security (brief 14) | A+D | vendor advisories (Cisco, Fortinet, Palo Alto, Juniper), CWE | Partly: vendor products yes, concepts directory |
| 8 | Cloud (brief 15) | A+C | AWS and GCP bulletins, MSRC, Kubernetes feed, OSV | Covered for bulletins; CSPM/CIEM are directory |
| 9 | AI & emerging (brief 16) | C+A | news; AI libraries via OSV (PyPI) | Partly: "LLM vulnerabilities" via CVEs on AI packages + news |
| 10 | Identity (brief 22) | A+B | vendor Products (Okta, Entra ID, Keycloak), CWE-287/306 | Partly |
| 11 | Forensics & IR (brief 18) | D+C | news, tool Products | Mostly directory |
| 12 | OSINT (brief 17) | D + lookup | crt.sh, RDAP | Gap for most; lookups only |
| 13 | AppSec (brief 19) | B+A | CWE, OWASP (reference), GHSA | Covered via CWE |
| 14 | Hardware, firmware, IoT (brief 20, 21) | A+C | CISA ICS (CSAF), CERT/CC, vendor PSIRTs | Partly |
| 15 | Pentest & research (brief 7, 29) | C+D | Release feeds of tools, research blogs | Partly |
| 16 | Ransomware & breaches (brief 11, 13) | C | news, ransomware.live (permission) | Partly: news yes, structured victims only with permission |
| 17 | Cryptography (brief 26) | A+D | OpenSSL and other libraries as Products, CWE-310s | Partly |
| 18 | Security products & vendors (brief 23, 24) | A+D | vendor Products + their PSIRT feeds | Covered as directory + advisories |
| 19 | Standards & compliance (brief 28) | D+C | reference pages, regulator news | Directory |
| 20 | Mobile & telecom | A+C | Android (OSV), Apple CVEs, news | Partly |
| 21 | Email & messaging | A+C | Exchange, M365 (MSRC), news | Partly |
| 22 | Dark web & underground | — | none lawful and free | **Gap**: editorial only |
| 23 | Supply chain | A+B+C | OSV malicious packages (`MAL-` IDs), GHSA, news | Covered |
| 24 | Critical infrastructure (brief 27) | C+A | CISA ICS, news | Partly |
| 25 | Technology news (brief 3) | C | tech RSS | Covered (headline + link) |
| 26 | Security tools directory (brief 23) | D+A | curated + release feeds | Directory |
| 27 | Education (brief 30) | D | curated | Directory |
| extra | Cyber insurance, market intelligence | C | news only | Gap for data |

## Legal and licence risks

1. **News content.** No outlet grants republication. Keep to the headline, link, date and the feed's own excerpt, and show the outlet's name. Ask BleepingComputer, and any outlet whose terms forbid storage, before ingesting their feed.
2. **Non-commercial licences.**
   - Malpedia (CC BY-NC-SA), AlienVault OTX (EULA: non-commercial) and ransomware.live (permission for commercial use) are non-commercial.
   - MalwareBazaar and URLhaus may need a paid commercial API.
   - Chainguard OSV data is CC-BY-NC-ND.
   - Whether the site counts as "commercial" (ads, a paid tier) decides what can be used.
3. **Share-alike.** Ubuntu's OSV data is CC-BY-SA 4.0, and endoflife.date's Wikipedia-derived descriptions are CC BY-SA. Showing them is fine with attribution. Mixing them into a combined dataset others reuse spreads the share-alike terms.
4. **Attribution duties grow with every Source.**
   - **Already covered:** NVD, GitHub, CVE and OSV, by ADR-0014.
   - **New Sources each add their own credit:** MITRE (ATT&CK, CWE and CAPEC notices), FIRST (EPSS), Red Hat, VulnCheck ("prominent") and ransomware.live (name and link).
   - The About page needs them all (ADR-0014).
5. **Trademarks.** "MITRE ATT&CK®" usage rules; the NVD no-endorsement notice.
6. **IoCs and malware.** Publishing live malicious URLs or hashes needs care. Show them as defanged text, never as links, and never host samples.
7. **Scraping.** Apple and VMware have no feed. Their CVEs come through the CVE List, so scraping isn't needed (ADR-0006).
8. **Personal data.** Breach and ransomware-victim data names organisations and sometimes people. Show organisation-level facts from the source only, with no personal data, so the GDPR footprint stays small (ADR-0015).

## Suggested order for new Sources

1. **Store CWE from CVE records and load CWE and CAPEC:** unlocks kind B for group 1.
2. **EPSS (daily CSV):** a "fix this first" ranking with KEV.
3. **endoflife.date:** EOL and latest-version facts for software Products.
4. **Category-owned feeds and news:** kind C, starting with official sources (CISA, NCSC, ISC, vendor PSIRT RSS) before commercial outlets.
5. **MSRC CVRF:** Patch Tuesday.
6. **Generic CSAF adapter:** Cisco, Siemens, CISA ICS and others in one adapter.
7. **ATT&CK and MISP galaxy as reference data:** threat-actor and malware profiles.
8. **ThreatFox aggregates and ransomware.live:** only after the licence decision.

## Open questions

These also appear in [brief-vs-current-plan.md](brief-vs-current-plan.md#decisions-for-the-user) with recommendations.

- Will the site be commercial (ads, a paid tier)? That decides whether OTX, Malpedia, ransomware.live and parts of abuse.ch can be used.
- News: headline-and-link only (recommended), or ask outlets for permission to show more?
- "Zero-day": which rule makes an Advisory a zero-day? The recommendation is to say "exploited before a fix" only when KEV and the vendor confirm it.
