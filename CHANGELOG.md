# Changelog

What changed in each release, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

### Security

- Slow public requests can no longer hold up Syncs or the Admin: they have their own database connections and a 10-second limit.
- Search and "Fix this first" allow 60 requests a minute per Visitor, together.
- An Advisory search with only excluded words finds nothing instead of nearly everything, unless a filter narrows the list.
- The server checks at most two Admin passwords at once.
- The Docker image leaves out secret files in any folder, and Postgres cannot gain privileges.

### Changed

- "Fix this first", Category, Product, Vendor and Bulletin lists, search and feeds read the database far less, so they load faster on a full database.
- Restarting the site no longer merges every Source Record again. It does so only when the merge code changed, so the first start with this version does it once more.
- Merging Source Records into Advisories is about twice as fast.
- Lists asked for regularly answer at once while they refresh, so they can be up to 5 minutes older than before.
- The server shuts down within Docker's time limit even with a slow request open, and its health check costs far less.

### Fixed

- Confirmed and rejected possible Matches hold when an Advisory's ID changes, such as a GHSA that gains a CVE.

## [1.0.0] - 2026-12-27

### Added

- Advisories merged from the CVE List, NVD, GitHub, OSV, CISA, Wordfence, Microsoft and CSAF vendor Sources, each fact with its Source.
- "Fix this first", exploited and zero-day lists, and what changed this week.
- A Catalog of Products and Vendors in a Category tree, with Releases, Lifecycles, Fixes and Bulletins.
- One search across Products, Advisories, Categories and news.
- Following Products and Vendors in the browser, without an account; Atom feeds and CSV downloads.
- Threat profiles from ATT&CK and the MISP galaxy.
- The Admin area: Match review, the Catalog editor, Suggestions, Sync, sign-in log and audit log.
- A Docker site with Postgres, database backups with a restore test, and a launch check.

### Changed

- The Docker site runs Postgres 19, on a new volume. `site:up` stops until you have moved your data as `docs/operations.md`, "Upgrade Postgres", says.

### Fixed

- The remote code execution pages ("Fix this first" and the Category page) load in about a second or two on a full database, not 5 to 13 seconds.
