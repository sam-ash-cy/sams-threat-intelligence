# Changelog

What changed in each release, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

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

- The Docker site runs Postgres 19, on a new volume. Before `site:up`, move your data as `docs/operations.md`, "Upgrade Postgres", says, or the site starts on an empty database.
