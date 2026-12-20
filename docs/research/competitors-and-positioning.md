# Competitors and positioning

What other enterprise and free sites do well, what they lack, and what this site can borrow or do better. Researched 2026-12-20 from each product's own site, docs and pricing pages, where they could be read.

- Prices change often, and several vendors do not publish them, so treat every price as a snapshot.
- _Unverified_ marks a claim that came only from a third-party listing.
- We borrow **general feature ideas and patterns only**: no branding, text, data or proprietary content.

Effort: **S** is days, **M** is one to two weeks, **L** is several weeks. Phases refer to the roadmap in [brief-vs-current-plan.md](brief-vs-current-plan.md#revised-roadmap).

## Competitors

### Enterprise threat intelligence

**Recorded Future**

- **Audience:** large security teams.
- **Price:** quote-based by package and organisation size, plus a free "Sandbox" ([license options](https://www.recordedfuture.com/license-options)). A UK government marketplace listing shows £10,125 a user a year (_listing may be dated_).
- **Does well:** a huge breadth of sources, risk scores on everything, alerting, and analyst reports.
- **Lacks:** affordability, and transparency for a non-expert. Its scores are a black box.
- **Worth borrowing:**
  - a single "risk" number with the **reasons listed underneath**, which we'd make transparent: KEV, EPSS, CVSS, exposure (M, phase 5);
  - watchlist alerts (M, phase 10).
- **Gap we can fill:** free, explainable prioritisation for people who can't buy enterprise CTI.

**Google Threat Intelligence / Mandiant**

- **Audience:** large enterprises and governments.
- **Price:** licensed by employee count, contact sales ([product page](https://cloud.google.com/security/products/threat-intelligence)). A UK government pricing document lists $215,000 a year for one package (_third-party listing_).
- **Does well:** first-hand incident-response intelligence on actors and campaigns, actor profiles, and the link to VirusTotal.
- **Lacks:** anything free for small teams, and a software or EOL view.
- **Worth borrowing:**
  - **threat-actor profile layout:** aliases, motivation, targeted sectors, linked malware and techniques, and a "confirmed vs assessed" label (M, phase 8).
- **Gap we can fill:** none on actor depth, so don't compete there. Our lane is the software and patch side.

**Feedly Threat Intelligence**

- **Audience:** CTI analysts.
- **Price:** about $19,200 a year from directory listings, with no price on Feedly's own page ([pricing](https://feedly.com/threat-intelligence/pricing), _figure unverified_).
- **Does well:**
  - AI that reads news and blogs and pulls out CVEs, actors and malware into "insight cards";
  - topic feeds built from many outlets.
- **Lacks:** a free tier for individuals, Product-level matching by Identifier, and EOL or release data.
- **Worth borrowing:**
  - **AI entity extraction from news:** CVE IDs, vendors and actors pulled out and linked, with human review (M, phase 9);
  - **one card per CVE or actor** that gathers every article mentioning it (S, phase 6);
  - **AI-built topic feeds** (M, phase 9).
- **Gap we can fill:** the same "news linked to CVEs" idea, free, and joined to real Product matching.

### Open-source analyst platforms

**OpenCTI (Filigran)**

- **Audience:** CTI teams running their own instance.
- **Price:** Community Edition free; Enterprise Edition by agreement, with a 30-day SaaS trial ([product](https://filigran.io/products/opencti), [EE docs](https://docs.opencti.io/latest/administration/enterprise/)). An AWS Marketplace private offer shows $250,000 for 12 months (_private offer_).
- **Does well:**
  - a STIX 2.1 knowledge graph, which is a standard format for threat data;
  - hundreds of connectors;
  - a relationship graph view;
  - the dashboard layout the owner's inspiration screenshot shows.
- **Lacks:**
  - for a visitor, it is an analyst tool: heavy to run (many services), and it needs an expert to feed and curate it;
  - nothing is public by default.
- **Worth borrowing:**
  - **a relationship panel** ("related": CVE ↔ Product ↔ actor ↔ malware ↔ article) as a simple list first, graph later (M, phase 8);
  - **dashboard tiles with 24-hour deltas** (S, phase 4);
  - **STIX 2.1 export** of our Advisories and profiles (M, phase 11).
- **Gap we can fill:** a public, no-install, no-expertise reading experience.

**MISP**

- **Audience:** CERTs and sharing communities.
- **Price:** free, AGPL-3.0 ([GitHub](https://github.com/MISP/MISP), [project](https://www.misp-project.org/)).
- **Does well:** IoC sharing between organisations, a mature taxonomy, and galaxies (CC0/BSD, which we can use as data).
- **Lacks:** a public reader, and it is built for analysts, not admins or developers.
- **Worth borrowing:**
  - **its taxonomies and galaxies as reference data:** actor aliases, sectors and countries (S, phase 8);
  - **TLP-style sharing labels**, adapted as our own "source confidence / verification" chip (S, phase 6).
- **Gap we can fill:** turning community knowledge into plain-English pages.

### CVE-first databases

**NVD**

- **Audience:** everyone.
- **Price:** free.
- **Does well:** CVSS, CPE and CWE enrichment; the reference source.
- **Lacks:**
  - a backlog of unenriched CVEs (ADR-0005 found only 6% had CPEs);
  - no Product pages, EOL, releases or prioritisation;
  - a dated UX.
- **Worth borrowing:** nothing new beyond its data, which we already use.
- **Gap we can fill:** Product-first pages that don't depend on NVD's backlog, through the Name tier (ADR-0005).

**OSV.dev**

- **Audience:** developers.
- **Price:** free ([osv.dev](https://osv.dev/)).
- **Does well:**
  - precise affected-version ranges per package;
  - a clean API;
  - a 40+ ecosystem bulk dump.
- **Lacks:** non-package software (Windows, appliances, SaaS), news, EOL and prioritisation.
- **Worth borrowing:**
  - **"is version X affected?" version-range checking** on a Product page. ADR-0011 stores ranges but doesn't evaluate them, so it needs a superseding ADR (L, phase 10).
- **Gap we can fill:** the same precision, beside everything that isn't a package.

**CVE Details**

- **Audience:** researchers and admins.
- **Price:** free tier plus paid plans (_unverified: the site refused automated reads_).
- **Does well:** browse by vendor → product → version, with statistics per product and per year.
- **Lacks:** _unverified_.
- **Worth borrowing:** **per-Product statistics**: Advisories per year by severity, and the share Exploited (S, phase 5).
- **Gap we can fill:** coverage transparency, EOL, releases and news on the same page.

**Vulners**

- **Audience:** security engineers and tool builders.
- **Price:** Free ("free forever", about 100 API credits a month), Basic $600 a month, Pro $1,300 a month, OEM custom ([pricing](https://vulners.com/pricing)). Its EULA limits free use to a personal licence ([EULA](https://vulners.com:443/static/docs/eula.pdf)).
- **Does well:** a huge search index (exploits, bulletins, CVEs), a query language, and an API.
- **Lacks:** a plain-English or non-expert UX, and free commercial use.
- **Worth borrowing:**
  - **a search with field filters** (`vendor:`, `kev:true`, `epss>0.5`) as an advanced mode (M, phase 7);
  - **saved searches** (S, phase 10).
- **Gap we can fill:** a free, readable site with the core of that search.

**VulnCheck**

- **Audience:** vulnerability management teams.
- **Price:**
  - free Community: VulnCheck KEV, NVD++, an exploit database (XDB), "Initial Access" intelligence;
  - paid Exploit & Vulnerability Intelligence ([community](https://www.vulncheck.com/community), [KEV FAQ](https://docs.vulncheck.com/community/vulncheck-kev/faq)).
- **Does well:** a KEV list that goes beyond CISA's, exploit PoC links, and exploitation timelines (paid).
- **Lacks:** EOL, releases and a public Product view.
- **Worth borrowing:**
  - **use VulnCheck KEV as a second "exploited" signal**, with the required attribution (S, phase 5);
  - an **"exploit available" badge** driven by typed Exploit references (ADR-0033) (S, phase 5).
- **Gap we can fill:** a free public view that combines exploit signals with Product pages.

**cvefeed.io**

- **Audience:** admins and analysts.
- **Price:** Free, then about $15, $50 and $100 a month, per a search snippet of its pricing page (_figures unverified_; [subscription page](https://cvefeed.io/subscription)).
- **Does well:** a CVE feed with alerts and a news section.
- **Lacks:** _unverified_.
- **Worth borrowing:** **a daily or weekly email digest** of followed Products (M, phase 10).
- **Gap we can fill:** EOL and releases, coverage transparency, and free alerts.

**Vulmon**

- **Audience:** admins and researchers.
- **Price:** free, plus "Vulmon Alerts" ([vulmon.com](https://vulmon.com/)).
- **Does well:** search across vendors, products and vulnerability types, and trending vulnerabilities.
- **Lacks:** _unverified_.
- **Worth borrowing:** **a "trending" list** ranked by new KEV entries, EPSS jumps and news mentions, with the reason shown (S, phase 6).
- **Gap we can fill:** the same, with stated reasons.

### Product-follow alerting (closest competitor)

**OpenCVE**

- **Audience:** IT teams that want alerts for their vendors and products.
- **Price:** a Free plan (sign up and you're on it), paid plans monthly or yearly, and quotes for on-premise ([opencve.io](https://www.opencve.io/)). A secondary blog lists 5 free subscriptions and $19 a month for 15 (_unverified_).
- **Code:** published under the **Business Source License 1.1**, so it is source-available, not open source ([LICENSE](https://github.com/opencve/opencve/blob/master/LICENSE)).
- **Sources:** MITRE (CVE List), CISA Vulnrichment, NVD and Red Hat, with a fixed priority for conflicting fields. KEV and SSVC come from Vulnrichment ([KB docs](https://docs.opencve.io/concepts/kb/)).
- **Does well:**
  - vendor and product subscriptions;
  - email, Slack and webhook alerts on new or changed CVEs;
  - per-project subscriptions;
  - AI enrichment and "remediation plans" on paid plans (_details unverified_).
- **Lacks:**
  - it is **CVE-only**: no package ecosystems through OSV or GitHub Advisories, no WordPress plugin data, no EOL, releases or vendor bulletins;
  - no public "coverage" statement per Product;
  - its free tier is capped, and alerts need an account.
- **Worth borrowing:**
  - **vendor-level Follow**, not only Product (S, phase 10);
  - **"what changed" alerts**: notify when an Advisory gains KEV status, a fix or a CVSS score, not only when it's new (M, phase 10);
  - **field-priority rules** for merging, documented publicly (S, phase 5, extends ADR-0007);
  - **webhooks and Slack** as alert targets (M, phase 10).
- **Gap we can fill:**
  - **multi-source matching** beyond CVEs (OSV, GitHub, Wordfence);
  - **EOL and releases**;
  - **Coverage transparency**;
  - **free, no-signup Following**.

### Developer-focused

**Snyk Vulnerability Database**

- **Audience:** developers.
- **Price:** the database is free to browse ([security.snyk.io](https://security.snyk.io/), [docs](https://docs.snyk.io/scan-with-snyk/snyk-open-source/manage-vulnerabilities/snyk-vulnerability-database)); scanning is a paid platform.
- **Does well:** package pages with each vulnerability's fix advice and a health score.
- **Lacks:** non-package software and news; the data is proprietary.
- **Worth borrowing:** **"Fixed in version …" shown prominently** on each Advisory and Product (S, phase 5, from the ranges we store).
- **Gap we can fill:** the same clarity for operating systems, appliances and cloud.

**GitHub Advisories and Dependabot**

- **Audience:** developers.
- **Price:** free.
- **Does well:** reviewed advisories, automatic pull requests, and clean advisory pages. ADR-0016 already borrows its list layout.
- **Lacks:** anything outside package ecosystems.
- **Worth borrowing:** nothing new.
- **Gap we can fill:** the software beyond packages.

**Socket**

- **Audience:** developers and AppSec.
- **Price:** a Free plan with scanning, a REST API and install-time blocking, per Socket's own comparison page (_vendor claim_, [compare](https://www.socket.dev/compare/socket-vs-snyk.md)).
- **Does well:** **malicious package** detection, beyond known CVEs.
- **Lacks:** a general-software view.
- **Worth borrowing:**
  - **show malicious-package advisories** (OSV `MAL-` IDs) as their own Category under Supply Chain (S, phase 5).
- **Gap we can fill:** that view beside the rest of the software estate.

### News

**The Hacker News and BleepingComputer**

- **Audience:** a broad security audience.
- **Price:** free, ad-funded.
- **Does well:** speed, readable stories, and topic tags.
- **Lacks:** structured links from a story to the affected Product, KEV status or fix version.
- **Worth borrowing:**
  - **a "breaking" strip** limited to official alerts: CISA, KEV additions, vendor emergency patches (S, phase 6);
  - topic tags (S, phase 6).
- **Gap we can fill:** every news item linked to the Advisories and Products it mentions. We show the headline and link only and send readers to the outlet, so we aren't a competitor to them; see the licence notes in [category-source-coverage.md](category-source-coverage.md#news-groups-5-and-25).

## Testing the candidate differentiators

| Candidate                                                                                                         | Already done by                                                                                                                                                                         | Verdict                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Product-first page**: every Source merged, KEV, fixed-in version, EOL, latest releases, related news            | Pieces exist apart: OpenCVE (CVE-only per product), Snyk (packages, fix versions), CVE Details (product stats), endoflife.date (EOL only). No one found combines them for all software. | **Unique as a combination.** No single feature is new, but the merged page is.                                           |
| **"Fix this first"** ranking from KEV + EPSS + exploit available, not CVSS alone                                  | Enterprise tools (Recorded Future risk scores, VulnCheck paid timelines) and many small free tools that combine KEV and EPSS                                                            | **Not unique on its own.** What's distinctive is applying it **per followed Product**, with the reasons shown, for free. |
| **Coverage transparency** per Product (ADR-0034)                                                                  | None found that says "we cannot see X for this product, and why"                                                                                                                        | **Genuinely unique.** Cheap, and builds trust.                                                                           |
| **Plain English for admins, developers and small businesses**, with labelled AI summaries that never invent facts | Feedly and OpenCVE use AI, but in paid tiers and aimed at analysts                                                                                                                      | **Partly unique**: the audience and free access are; the AI itself isn't.                                                |
| **Free, no-signup Following** (built), accounts optional                                                          | Every alerting competitor needs an account                                                                                                                                              | **Unique for Following.** Alerts will still need an email, so accounts stay optional.                                    |
| **Security + tech together**: releases, patches, EOL, news                                                        | News sites have stories; CVE databases have CVEs; endoflife.date has EOL. No one found joins them per Product.                                                                          | **Unique as a combination**, and the natural home for the 300+ categories.                                               |

## Recommended positioning

> **One page per piece of software that tells you, in plain English, what's wrong with it, what's being exploited, what to patch first and whether it's still supported, from every public source, with nothing hidden about what we can and can't see. Free, no sign-up.**

This **confirms** the current recommendation, with two adjustments:

1. **The core is the Product page.** "Fix this first" is the headline feature on the home page and on every Category, computed over the Products in view. The 300+ Categories are browse paths into Products (kinds A and B), plus news and directory pages (kinds C and D).
2. **Threat actors, malware and IoCs come later, as context.** They are reference profiles (ATT&CK, MISP galaxy) linked from Advisories and news, not a competing CTI platform. Dark-web and IoC breadth is a Skip for now: the licences are non-commercial and the enterprise tools are far ahead.

Why not lead with threat intelligence? The enterprise players have first-hand data we can't get. The free CTI data that exists is often non-commercial. Analysts who need it already have OpenCTI or MISP. The software and patch side is where free sources are rich and no one joins them up.

## Borrow / Fill / Skip

| #   | Idea                                                                                          | From                              | Call             | Phase            | Why                                                                     |
| --- | --------------------------------------------------------------------------------------------- | --------------------------------- | ---------------- | ---------------- | ----------------------------------------------------------------------- |
| 1   | Product page merging every Source + KEV + fixed-in + EOL + releases + news                    | Snyk, OpenCVE, endoflife.date     | **Fill**         | 5                | Our core; no one combines it                                            |
| 2   | "Fix this first" ranking with reasons (KEV, EPSS, exploit available, CVSS)                    | Recorded Future, VulnCheck        | **Borrow**       | 5                | High value, small: KEV is in, EPSS is one Source                        |
| 3   | Coverage transparency per Product                                                             | —                                 | **Fill**         | built (ADR-0034) | Unique; keep it prominent                                               |
| 4   | "Fixed in version …" shown prominently                                                        | Snyk                              | **Borrow**       | 5                | Ranges already stored                                                   |
| 5   | Per-Product statistics (per year, severity, % Exploited)                                      | CVE Details                       | **Borrow**       | 5                | One query over existing data                                            |
| 6   | Second "exploited" signal (VulnCheck KEV) + "exploit available" badge                         | VulnCheck                         | **Borrow**       | 5                | Typed Exploit refs exist (ADR-0033); VulnCheck needs attribution        |
| 7   | Malicious-package Category (OSV `MAL-`)                                                       | Socket                            | **Borrow**       | 5                | Already in OSV data                                                     |
| 8   | Documented field-priority rules for merging                                                   | OpenCVE                           | **Borrow**       | 5                | Extends ADR-0007; transparency                                          |
| 9   | Dashboard tiles with 24-hour/7-day deltas                                                     | OpenCTI                           | **Borrow**       | 4                | Stat tiles exist (ADR-0030)                                             |
| 10  | "Trending" list with stated reasons                                                           | Vulmon                            | **Borrow**       | 6                | Cheap once EPSS and news exist                                          |
| 11  | "Breaking" strip limited to official alerts                                                   | news sites                        | **Borrow**       | 6                | Official sources only, so no rumours                                    |
| 12  | One card per CVE or actor gathering every article that mentions it                            | Feedly                            | **Borrow**       | 6                | Alias extraction already links Bulletins (ADR-0012)                     |
| 13  | Source-confidence / verification chip                                                         | MISP (TLP idea)                   | **Borrow**       | 6                | The brief requires confirmed vs assessed                                |
| 14  | Field-filter search (`kev:true`, `epss>0.5`)                                                  | Vulners                           | **Borrow**       | 7                | An advanced mode over Postgres full-text search                         |
| 15  | Threat-actor profile layout (aliases, motivation, sectors, techniques, confirmed vs assessed) | Mandiant                          | **Borrow**       | 8                | ATT&CK + MISP galaxy give the data                                      |
| 16  | Relationship panel (list first, graph later)                                                  | OpenCTI                           | **Borrow**       | 8                | A list is S; a graph view is L and can wait                             |
| 17  | MISP taxonomies and galaxies as reference data                                                | MISP                              | **Borrow**       | 8                | CC0/BSD                                                                 |
| 18  | AI entity extraction from news (CVEs, vendors, actors) with review                            | Feedly                            | **Borrow**       | 9                | Regex covers CVE IDs; AI for the rest, labelled                         |
| 19  | AI-built topic feeds                                                                          | Feedly                            | **Borrow**       | 9                | Fills kind-C Categories without hand-tagging                            |
| 20  | Vendor-level Follow                                                                           | OpenCVE                           | **Borrow**       | 10               | Small once Products have vendors                                        |
| 21  | "What changed" alerts (gained KEV, fix or score)                                              | OpenCVE                           | **Borrow**       | 10               | Less noise than "new CVE" alerts                                        |
| 22  | Email digest of followed Products                                                             | cvefeed.io                        | **Borrow**       | 10               | Needs email, so optional accounts                                       |
| 23  | Webhook and Slack alert targets                                                               | OpenCVE                           | **Borrow**       | 10               | Cheap after email                                                       |
| 24  | Saved searches                                                                                | Vulners                           | **Borrow**       | 10               | URL-encoded filters already exist (ADR-0016)                            |
| 25  | "Is version X affected?" checker                                                              | OSV                               | **Borrow**       | 10               | Needs a new ADR superseding ADR-0011; per-ecosystem range logic is L    |
| 26  | STIX 2.1 export                                                                               | OpenCTI                           | **Borrow**       | 11               | Lets analysts pull our data into their tools                            |
| 27  | Free, no-signup Following                                                                     | —                                 | **Fill**         | built            | Competitors require accounts                                            |
| 28  | Plain-English pages for non-experts                                                           | —                                 | **Fill**         | 5–9              | Audience gap across the board                                           |
| 29  | Full threat-actor attribution analysis                                                        | Mandiant, Recorded Future         | **Skip**         | —                | Needs first-hand incident data we don't have                            |
| 30  | Dark-web monitoring and leaked credentials                                                    | Recorded Future, Flare-type tools | **Skip**         | —                | No lawful free source; legal risk                                       |
| 31  | Live IoC feeds (raw indicators)                                                               | OTX, abuse.ch                     | **Skip** for now | —                | Non-commercial or paid licences; analysts already have MISP and OpenCTI |
| 32  | Malware sample hosting or sandboxing                                                          | MalwareBazaar                     | **Skip**         | —                | Safety and hosting risk; link out instead                               |
| 33  | Self-hosted multi-tenant analyst platform                                                     | OpenCTI, MISP                     | **Skip**         | —                | Different product; we are a public reader                               |
| 34  | Full-text news republishing                                                                   | news sites                        | **Skip**         | —                | Copyright; headline + link only                                         |
| 35  | Interactive relationship graph (canvas)                                                       | OpenCTI                           | **Skip** for now | —                | The list in #16 gives most of the value                                 |

## Decisions this adds

These are also listed in [brief-vs-current-plan.md](brief-vs-current-plan.md#decisions-for-the-user).

1. **Positioning.** Recommended: Product-first with "fix this first" as the headline. Alternative: lead with threat intelligence.
2. **Threat actors, dark web and IoCs.** Recommended: actor and malware **profiles as reference data**, later (phase 8). Skip dark-web and raw IoC feeds.
3. **Commercial or not.** Recommended: **decide now** whether the site will carry ads or a paid tier. It decides which sources are allowed (OTX, Malpedia, ransomware.live and parts of abuse.ch are non-commercial or ask permission).
