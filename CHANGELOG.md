# Changelog

What changed in each release, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org).

## [Unreleased]

## [1.0.3] - 2026-12-27

### Changed

- Every table, search box, button, form, filter, pager and dialog is now one shared component, so pages look and behave the same. A test keeps it that way.
- Tab titles are the same whether a page is opened directly or from a link.
- Package ecosystem pages count Packages, Advisories, exploited and critical Advisories, each count linked to its list.
- Products, Vendors and Packages go back to the top of the list when you change page.
- The first start after this update merges every Advisory again once, in the background.

### Fixed

- The Advisory table on Category and other narrow pages shows its column names, and on phones each row names its Product, Exploited and Fix.
- The Sort box over the Advisory list is no longer squashed on phones.

## [1.0.2] - 2026-12-27

### Changed

- "Sync now" keeps to the limit of four Syncs at a time: it goes first in line and shows that it is waiting.

### Fixed

- Following, "Fix this first" and News cover every Product you follow, not only the first 200, and every page of the followed list shows names.

## [1.0.1] - 2026-12-27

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
- Source, Category and weekly stats answers are shared for a minute.
- The Products and Vendors pages no longer download each other's list.
- Scheduled Syncs run at most four at a time, besides the slow NVD and GitHub Advisories, and bulk Sources leave room for short ones.
- Feed Syncs write only the Bulletins that changed.
- Restarts skip Catalog files with nothing new.
- Pages load their code on hover, and lists that change slowly are asked for less often.

### Fixed

- Confirmed and rejected possible Matches hold when an Advisory's ID changes, such as a GHSA that gains a CVE.
- Threat profile links stay when an Advisory's ID changes, such as a GHSA that gains a CVE.
- A threat profile the Admin assessed or linked is kept when its Source drops it or a record cannot be read.
- A failed session check no longer closes the Admin page and loses typed text.
- A version from before a flaw is no longer shown as its fix.
- A failed backup deletes its half-written file.
- The Catalog editor asks before Open or Undo replaces unsaved text.
- Admin logs show only the filters in use, and search once typing pauses.
- Following counts every followed Product.
- Filter Categories' weekly numbers count their own Advisories.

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
