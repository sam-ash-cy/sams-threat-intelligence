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

**Identifier**:
A precise name for a Product in an outside system: a package (ecosystem plus name), a CPE, a WordPress plugin or theme slug, a GitHub repository, or a vendor and product name pair as written in CVE records.
_Avoid_: Key, ID on its own

**Coverage**:
Which Sources are currently able to report on a Product. A Product with no working Source is "not covered".
_Avoid_: Support, monitoring

### Fetching

**Source**:
One outside provider of vulnerability data, such as OSV, NVD, CISA KEV or a single RSS feed.
_Avoid_: Provider, integration, "feed" for anything that is not RSS or Atom

**Route**:
The kind of access a Source uses: aggregator API, feed, keyed API or scrape.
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
The link between an Advisory and a Product it affects, with its tier: exact (by package, CPE, slug or repository), name (by vendor and product name) or possible (by keyword).
_Avoid_: Hit, mapping

**Bulletin**:
A post from a vendor or project feed, such as a release announcement, attached to the Product whose feed it came from. It is not an Advisory and has no severity.
_Avoid_: News, post, article

**Exploited**:
Describes an Advisory listed in CISA's Known Exploited Vulnerabilities catalog.
_Avoid_: Active, critical, zero-day

### People

**Admin**:
The one person who curates the Catalog, approves Suggestions and watches Source health.
_Avoid_: Owner, moderator

**Visitor**:
Anyone using the public site. Visitors have no account.
_Avoid_: User, customer, member

**Follow**:
A Visitor's choice to keep a Product in their personal Following view, stored only in their own browser.
_Avoid_: Subscribe, watch, star

**Suggestion**:
A Visitor's request to add a Product to the Catalog, waiting for the Admin.
_Avoid_: Request, submission
