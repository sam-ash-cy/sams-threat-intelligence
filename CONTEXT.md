# Sam's Threat Intelligence

A dashboard that collects published vulnerability information for the technologies a user watches, and groups it by category.

## Language

### Catalog

**Product**:
A technology being watched, such as PHP, WordPress, the Elementor plugin or the `laravel/framework` package.
_Avoid_: Item, target, asset, software

**Category**:
A label that groups Products for browsing. A Product can have several.
_Avoid_: Topic, group, tag

**Watch-all Category**:
A Category marked to watch every WordPress plugin or theme, not only those its Products name. Wordfence then stores every record of that kind.
_Avoid_: Wildcard, catch-all

**Catalog**:
The full set of Products and Categories being watched. It lives in the database; catalog YAML files are only for import and export.
_Avoid_: Watchlist, config

**Vendor**:
The company or project that makes a Product, such as Microsoft, Cisco or the PHP Group. Curated by the Admin; not used for matching (ADR-0060). A Product has at most one.
_Avoid_: Manufacturer, publisher (a publisher is who wrote a Bulletin or feed)

**Identifier**:
A precise name for a Product in an outside system: a package (ecosystem plus name), a CPE, a WordPress plugin or theme slug, a GitHub repository, a name on endoflife.date, or a vendor and product name pair as written in CVE records.
_Avoid_: Key, ID on its own

**Coverage**:
Which Sources are currently able to report on a Product. A Product with no working Source is "not covered".
_Avoid_: Support, monitoring

### Fetching

**Source**:
One outside provider of vulnerability data, such as OSV, NVD, CISA KEV or a single RSS feed.
_Avoid_: Provider, integration, "feed" for anything that is not RSS or Atom

**Route**:
The kind of access a Source uses: aggregator API, feed, keyed API, scrape, or dataset (a download of a whole reference dataset, such as ATT&CK).
_Avoid_: Method, channel

**Sync**:
One run that fetches what a Source has changed since its last successful run.
_Avoid_: Pull, refresh, poll, crawl

**Source Record**:
One item exactly as a Source returned it, before merging.
_Avoid_: Raw advisory, entry

### Intelligence

**Advisory**:
One vulnerability, merged from every Source Record that describes it.
_Avoid_: CVE (not every Advisory has one), alert, vuln

**Alias**:
One of the IDs an Advisory is known by, such as a CVE, GHSA or PKSA ID.
_Avoid_: Reference

**Match**:
The link between an Advisory and a Product it affects, with its tier: exact (by package, CPE, slug or repository), name (by vendor and product name) or possible (by keyword). The Admin confirms or rejects possible Matches in the review queue; a confirmed one is kept at the name tier, a rejected one is dropped, across rebuilds (ADR-0051).
_Avoid_: Hit, mapping

**Bulletin**:
A post from a vendor or project feed, such as a release announcement, attached to the Product whose feed it came from. A post from a feed a Category owns, such as a CISA alert, is a Bulletin with no Product (ADR-0042). It is not an Advisory and has no severity.
_Avoid_: News, post, article

**Breaking strip**:
The official and vendor Bulletins of the last 24 hours, at the top of Latest (ADR-0042).
_Avoid_: Ticker, alerts bar

**Publisher**:
Who wrote a Bulletin or publishes a feed, in our own words, with its kind: official (government or CERT), vendor, project, research or outlet (ADR-0042). A Bulletin's label says "Official", "Vendor" or "Reported by" the publisher.
_Avoid_: Author, outlet on its own, Vendor (a Vendor makes Products)

**Category kind**:
What fills a Category's main list: its Products, a saved Advisory filter, its own feeds, or curated directory text and links (ADR-0039).
_Avoid_: Type, template

**Section**:
A top-level Category, marked as a section, shown in the top bar's Categories menu and on `/categories` (ADR-0039, ADR-0040). Planned.
_Avoid_: Division, menu

**Release**:
A published version of a Product, with its date and link, as a Source states it (ADR-0045).
_Avoid_: Update, build

**Lifecycle**:
A Product's release cycles and their support and end-of-life dates, as a Source states them (ADR-0045).
_Avoid_: Support status, EOL on its own

**Fix**:
The version or vendor instruction that a Source says resolves an Advisory. Never inferred from the latest Release (ADR-0045).
_Avoid_: Patch (a Patch is a reference type, ADR-0033), solution

**Weakness**:
The CWE type an Advisory is classified under (ADR-0044).
_Avoid_: Vulnerability type, category

**Fix-first tier**:
Where an Advisory ranks in "Fix this first", with the reasons shown (ADR-0047). Planned.
_Avoid_: Risk score, priority score

**Terms**:
What a Source allows us to store, show and reuse, recorded with the Source (ADR-0043). Planned.
_Avoid_: Licence on its own, compliance

**Threat profile**:
A reference page for a threat actor, malware family, tool, campaign or technique, as one Source describes it, such as ATT&CK or the MISP galaxy (ADR-0052), at `/threat-profiles`. Each relation is `reported` by a Source or `assessed` by the Admin with a reason; an Advisory or Bulletin is linked only after the Admin confirms it mentions the profile's ATT&CK ID.
_Avoid_: Threat, actor database

**Exploited**:
Describes an Advisory listed in CISA's Known Exploited Vulnerabilities catalog.
_Avoid_: Active, critical, zero-day

**Zero-day label**:
"Exploited before a fix": set by the Admin on an Advisory, only with a link to a vendor or CISA statement saying so, and shown on its Advisory page (ADR-0047). Never set automatically.
_Avoid_: Zero-day on its own for news or unlabelled Advisories

### People

**Admin**:
The one person who curates the Catalog, approves Suggestions and watches Source health.
_Avoid_: Owner, moderator

**Visitor**:
Anyone using the public site. Visitors have no account.
_Avoid_: User, customer, member

**Follow**:
A Visitor's choice to keep a Product or a Vendor (every Product it has) in their personal Following view, stored only in their own browser.
_Avoid_: Subscribe, watch, star

**Suggestion**:
A Visitor's request to add a Product to the Catalog, or an Identifier, feed or correction to a tracked one, waiting for the Admin (ADR-0067).
_Avoid_: Request, submission
