# Changelog

What changed in each release, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

### Changed

- Source, Category and weekly stats answers are shared for a minute.
- The Products and Vendors pages no longer download each other's list.
- Scheduled Syncs run at most four at a time, besides the slow NVD and GitHub Advisories, and bulk Sources leave room for short ones.
- Feed Syncs write only the Bulletins that changed.
- Restarts skip Catalog files with nothing new.
- Pages load their code on hover, and lists that change slowly are asked for less often.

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
