<div align="center">

<img src="docs/assets/logo.svg" alt="Threat Intel logo" width="96" height="96">

# Threat Intel

**The newest vulnerabilities for the software you use, from public sources, in one calm place.**

[![CI](https://github.com/sam-ash-cy/sams-threat-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/sam-ash-cy/sams-threat-intelligence/actions/workflows/ci.yml)
[![Bun](https://img.shields.io/badge/Bun-1.5-000000?logo=bun&logoColor=white)](https://bun.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)

</div>

Threat Intel collects security advisories from the CVE List, NVD, GitHub, OSV, CISA,
vendors and news feeds on a schedule. It merges the records that describe the same
vulnerability into one Advisory, links each Advisory to the Products it affects, and
shows what to fix first. Visitors need no account: they browse, search and follow
Products in their own browser.

## Features

- **Latest and exploited**: new Advisories, those in CISA's Known Exploited list, and what changed this week.
- **Fix this first**: a ranked list (exploited, likely to be exploited, severe) with the reason for each place.
- **Products and Vendors**: thousands of Products in a category tree, each with its Advisories, fixes, releases and news.
- **One search**: Products, Advisories, Categories and news in one box; a CVE ID opens its Advisory.
- **Follow without an account**: followed Products and Vendors stay in your browser, with export and import.
- **Feeds and exports**: Atom feeds per Product, Vendor and ecosystem; CSV downloads of lists.
- **Every fact sourced**: each Advisory lists the Sources that said what, and `/status` shows each Source's health and terms.
- **Admin tools**: review uncertain matches and Suggestions, edit the Catalog and start a Sync, with an audit log.

## Screenshots

| Home                                                               | Advisory                                           |
| ------------------------------------------------------------------ | -------------------------------------------------- |
| ![Home page with the latest Advisories](docs/screenshots/home.png) | ![An Advisory page](docs/screenshots/advisory.png) |
| **Product**                                                        | **Search results**                                 |
| ![A Product page](docs/screenshots/product.png)                    | ![Search results](docs/screenshots/search.png)     |
| **Fix this first**                                                 | **News**                                           |
| ![The Fix this first list](docs/screenshots/fix-first.png)         | ![The News page](docs/screenshots/news.png)        |

## Quick start

You need [Bun](https://bun.com) 1.5. The local database is PGlite, so nothing else is needed.

```sh
bun run setup        # install, and load the catalog into ./data/pglite
bun run web:build    # build the website
bun run dev          # open http://localhost:3000
bun run check        # lint, typecheck and every test
```

Or, with Docker running, `bun run site:up` starts the site and Postgres on
http://localhost:3000. Advisories appear after `bun run sync`. See
[docs/development.md](docs/development.md) for everything else.

## Configuration

Settings come from environment variables (see [.env.example](.env.example)).
Two set the site's identity and override what the Admin sets at `/admin/settings`:

- `SITE_NAME`: the name in the header, titles and feeds (1 to 60 characters).
- `SITE_LOGO_PATH`: an absolute path to a PNG, WebP or SVG of up to 256 KB. Never a URL.

## Documentation

- [Overview](docs/overview.md): what the site does, who it is for, where the data comes from
- [Pages](docs/pages.md): every page of the site
- [Folder structure](docs/folder-structure.md): where everything is
- [Architecture](docs/architecture.md): how data flows, and the key decisions
- [Development](docs/development.md): set up, run, test, every command
- [Security](docs/security.md): the rules every change follows
- [Operations](docs/operations.md), [Launch checklist](docs/launch-checklist.md), [Privacy record](docs/privacy-record.md)
- [Contributing](CONTRIBUTING.md): how a change reaches `main` and becomes a release; [Changelog](CHANGELOG.md)
- [Glossary](CONTEXT.md) and [reporting a vulnerability](SECURITY.md)

## Data sources and attribution

The data comes from public sources, each used under its own terms, recorded with
its code and shown on the site's `/status` page: the CVE Program's CVE List, the NIST
National Vulnerability Database, GitHub Advisory Database, OSV, CISA Known Exploited
Vulnerabilities, FIRST EPSS, Wordfence Intelligence, MITRE CWE, CAPEC and ATT&CK, the
MISP galaxy, CSAF vendor advisories, Microsoft MSRC, endoflife.date and vendor and
official news feeds. Their content stays under its publishers' licences.

## Licence

Licensed under the GNU AGPL v3.0 or later. If you run a modified version as a network service, you must offer its source to its users. See [LICENSE](LICENSE).

Copyright (C) 2026 sam-ash-cy
