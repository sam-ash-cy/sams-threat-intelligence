# Pages

Every page of the website, as routed in `apps/web/src/app-router.tsx`. Lists keep
their filters, sort and page number in the URL, so any view can be bookmarked or
shared. An unknown address shows the not-found page with a search box.

## Public

| Path                                     | What it shows                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `/`                                      | Home: what the site is, search, this week's numbers, the latest Advisories with filters, Fix this first |
| `/following`                             | The Products and Vendors you follow (kept in your browser), their Fix this first and Advisories         |
| `/categories`                            | Every section with its Categories as tiles, with a search                                               |
| `/categories/$slug`                      | One Category: its Products, Advisories or news, child Categories and links                              |
| `/products`                              | Every tracked Product as a table: Vendor, Category, Advisories by severity, Follow                      |
| `/products/$slug`                        | One Product: Fix this first, Advisories with charts, fixes, releases, news and data sources             |
| `/vendors`                               | Every Vendor with its Product count and Advisories by severity                                          |
| `/vendors/$slug`                         | One Vendor: its Products, their Advisories, Fix this first, news and coverage                           |
| `/news`                                  | Every Bulletin (news post), newest first, searchable and filtered by kind of publisher                  |
| `/exploited`                             | Every Advisory in CISA's Known Exploited list, newest first, with zero-day marks                        |
| `/this-week`                             | The last 7 days in three short lists, each linking to its full list                                     |
| `/fix-first`                             | The whole Fix this first list, filtered by severity, exploited and date, with its rule and a CSV export |
| `/advisories/$id`                        | One Advisory: summary, affected Products and versions, fixes, CWE, EPSS, references, Sources, timeline  |
| `/threat-profiles`                       | Threat actors, malware, tools, campaigns and techniques, filtered by kind, Source and name              |
| `/threat-profiles/$sourceId/$externalId` | One threat profile: aliases, description, relations and who states each, linked Advisories              |
| `/search`                                | One search across Products, Advisories, Categories and news; an exact ID opens its record               |
| `/ecosystems`                            | Each package ecosystem (npm, PyPI and so on) with its package count and Advisories by severity          |
| `/ecosystems/$name`                      | One ecosystem: its packages, a feed, and its Advisories with filters                                    |
| `/status`                                | Every data Source with its health, last Sync and terms of use                                           |
| `/suggest`                               | The Suggestion form: a new Product, or an Identifier, feed or correction for a tracked one              |
| `/about`                                 | What the site is, how matching works, coverage, who runs it and how to report a mistake                 |
| `/privacy`                               | The privacy notice                                                                                      |
| `/terms`                                 | The terms of use                                                                                        |

## Admin

Only for the Admin, behind the Admin login (and Cloudflare Access when hosted).
Never linked from public pages, never indexed.

| Path                 | What it shows                                                              |
| -------------------- | -------------------------------------------------------------------------- |
| `/admin`             | Sign-in, then Needs attention: everything waiting for the Admin            |
| `/admin/review`      | Old address: redirects to `/admin/matches`                                 |
| `/admin/suggestions` | Visitors' Suggestions to accept or reject                                  |
| `/admin/catalog`     | The Catalog editor: one Product or Category as YAML, with a filter preview |
| `/admin/matches`     | Possible Matches to confirm or reject, and undo of past decisions          |
| `/admin/conflicts`   | Merge conflicts and Sync skips to resolve or dismiss                       |
| `/admin/labels`      | Zero-day labels on Advisories                                              |
| `/admin/threats`     | Threat profile relations and ATT&CK mentions to confirm or reject          |
| `/admin/sources`     | Every Source with its health, terms and a "Sync now" button                |
| `/admin/audit`       | The audit log of Admin actions, paged by the server, with filters          |
| `/admin/sign-ins`    | The sign-in log: every Admin sign-in, failure and sign-out, with its IP    |
| `/admin/settings`    | The site name and logo, each with a reset to the default                   |

## Not pages, but served too

| Path                          | What it is                                                    |
| ----------------------------- | ------------------------------------------------------------- |
| `/api/...`                    | The public read API the website uses (JSON)                   |
| `/feeds/...atom`              | Atom feeds per Product, Vendor, ecosystem and newly exploited |
| `/api/site`, `/api/site/logo` | The site name and logo, for the header, footer and tab icon   |
| `/health`, `/health/sync`     | Health checks for uptime monitors                             |
| `/robots.txt`, `/sitemap.xml` | For search engines                                            |
