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

**Catalog**:
The full set of Products and Categories being watched.
_Avoid_: Watchlist, config

**Identifier**:
A precise name for a Product in an outside system: a CPE, a package (ecosystem plus name), a WordPress plugin or theme slug, or a GitHub repository.
_Avoid_: Key, ID on its own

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
The link between an Advisory and a Product it affects, with a confidence: by Identifier or by keyword.
_Avoid_: Hit, mapping

**Exploited**:
Describes an Advisory listed in CISA's Known Exploited Vulnerabilities catalog.
_Avoid_: Active, critical, zero-day
