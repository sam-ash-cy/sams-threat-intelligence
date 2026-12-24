# Website design

How the website looks and is organised, what is planned, and the walkthrough every UI change repeats. ADR-0016 and ADR-0068 decide; this file explains and plans. Code names follow CONTEXT.md; screen text uses plain words (ADR-0068).

## Direction

A reference site, read in a hurry by people who run software: closer to a well-kept manual than a dashboard.

- **Greys and one blue.** Colour means something: blue is a link or the current choice, and the severity colours are severity. Nothing else is coloured.
- **IBM Plex Sans** for text, **IBM Plex Mono** for CVE IDs, versions and vectors. Self-hosted, no CDN.
- **Hairlines, not shadows.** 1 px borders separate things. Only floating layers (menus, the search palette, the drawer) cast a shadow.
- **Sentence case everywhere.** No all-caps labels, no eyebrows over headings, no "A · B · C" meta strings in new work.
- **Dense, not cramped.** 14 px body, 13 px for list meta, 1.5 line height, 24 px tap targets at minimum.
- **Plain words.** "News", not Bulletins; "tracked products", not the Catalog; "data sources", not Sources.

## Tokens

All tokens are CSS variables in `apps/web/src/styles.css`, exposed to Tailwind through `@theme`. `token-contrast.test.ts` checks every text and shape pairing in both themes.

| Token            | Light     | Dark      | Use                                  |
| ---------------- | --------- | --------- | ------------------------------------ |
| `page`           | `#f9f9f9` | `#0b0b0b` | the page behind everything           |
| `surface`        | `#ffffff` | `#191919` | cards, menus, inputs                 |
| `border`         | `#909090` | `#656565` | hairlines and control edges          |
| `text`           | `#191919` | `#efefef` | body text                            |
| `text-secondary` | `#666666` | `#9c9c9c` | meta: dates, sources, counts         |
| `accent`         | `#2273ce` | `#338ced` | links, focus ring, the current state |

Type: `text-dense` 13, `text-body` 14, `text-heading` 20, `text-title` 24, `text-display` 32 (px). Radius: 6 px on controls, pill only for chips. Space: `target` 1.5 rem (the smallest tap target), `control` 2 rem (a control's height). Layers: `z-sticky` for the header, `z-dialog` for menus, drawer and the skip link.

Dark is the system's choice until the visitor picks one. The toggle has two states, and choosing the system's theme again forgets the stored choice.

## Severity scale

Severity is always a **shape, a word and a colour**, so it reads without colour, in print and in forced colours.

| Severity | Shape           | Light     | Dark      |
| -------- | --------------- | --------- | --------- |
| Critical | filled diamond  | `#c4213f` | `#e5484d` |
| High     | filled triangle | `#b85c00` | `#f18a59` |
| Medium   | filled circle   | `#8a6a00` | `#fbb315` |
| Low      | outlined circle | text grey | text grey |
| Unscored | dash            | text grey | text grey |

Each shape reaches 3:1 against `page` and `surface` in its theme; the word beside it is ordinary text at 4.5:1.

## Pages and navigation

Header, left to right at 1024 px and wider: **Advisories** (`/`), **Exploited**, **Products**, **Vendors**, **Categories** (menu), **News**, **Following**, **About**; then search (`/` or ⌘K), theme. Below 1024 px all of these move into the menu drawer.

| Page                                    | Status                 | Nav slot                                                                                  |
| --------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------- |
| `/` Advisories                          | built, reordered       | header, first                                                                             |
| `/products`, `/vendors`                 | built (stage 1)        | header, after Advisories                                                                  |
| `/news`                                 | built (stage 1)        | header, after Categories                                                                  |
| `/exploited`                            | built (stage 2a)       | header, second (after Advisories); the home page's "newly known to be exploited" link     |
| `/this-week`                            | built (stage 2a)       | not in the header; the home page's "In the last 7 days" sentence links to it              |
| `/ecosystems`, `/ecosystems/:name`      | planned, stage 2/3     | header, next to Vendors at 1280 px and wider, otherwise in the Categories menu and drawer |
| `/watchlist`                            | exists as `/following` | header "Following"; no new page, `/watchlist` may redirect to it                          |
| `/status`                               | planned, stage 3       | footer, beside "Data sources and terms"; the freshness banner links to it                 |
| Atom feeds (product, vendor, exploited) | planned, stage 3       | a "Feed" link in each page's header actions, and `<link rel="alternate">`                 |
| `/fix-first`                            | built (stage 2a)       | not in the header; linked from the home page, product pages and Following                 |

- **`/exploited`**: known-exploited Advisories, newest first, by the date CISA KEV added them, with the Admin's zero-day labels and their proof. Its rule is stated in one sentence above the list.
- **`/fix-first`**: the whole Fix this first list, for what the visitor follows or every tracked product, or one product, vendor or category from the URL, with the ranking rule in words above it (ADR-0070).
- **`/this-week`**: the last 7 days in three short lists (newly exploited, new critical, new news), each linking to its full filtered list.
- **`/ecosystems/:name`**: npm, PyPI, Maven, Go, crates.io and the rest from OSV data; the latest Advisories for packages in that ecosystem.
- **`/status`**: every Source with its last Sync, health (shape and word) and terms. No secrets and no internal error text.
- **Feeds**: Atom only, same filters as the page, linked from the page they mirror.

## Visitor-task walkthrough

Every UI stage walks these tasks on the pages it changes, in a browser, before its PR. For each task note the clicks it takes, the empty, loading and error states, whether filters and sort survive Back and a shared link, keyboard-only use, and 375 px. Record problems and fixes in the PR's "Usability findings" table. `apps/web/e2e/visitor-tasks.e2e.ts` automates the stage 1 tasks; add each stage's to it.

1. **Is my product affected by anything exploited?** From the home page, find a product (by search, or `/products`), open it, and see whether any of its Advisories are known to be exploited.
2. **Find CVE-XXXX.** Type the ID anywhere search is offered; land on the Advisory in one step.
3. **What's new today?** From the home page, see today's Advisories and official news without scrolling past anything else.
4. **What should I fix first?** For followed products, read Fix this first and understand why each item is ranked where it is.
5. **Can I trust this?** From any Advisory, see which data sources said what, and when each was last synced.

Pages each later stage walks, with the tasks that apply:

| Page                              | Stage | Tasks                                                             |
| --------------------------------- | ----- | ----------------------------------------------------------------- |
| Advisory list (`/`, filters)      | 2     | 1, 3; filters kept in the URL, empty filter result, paging        |
| Advisory page                     | 2     | 2, 5; the answer first: affected, fixed in, exploited, what to do |
| News (`/news`, home aside)        | 2     | 3; publisher, date, link out                                      |
| Search results                    | 2     | 1, 2; no results, an ID with no Advisory, a product name          |
| Threat profiles                   | 2     | 5; who states each relation                                       |
| Fix this first                    | 2     | 4; tiers and reasons readable at 375 px                           |
| Zero-Day / `/exploited`           | 2     | 1; the rule stated beside the list                                |
| About and data sources            | 3     | 5; each source's terms, health and last sync                      |
| Admin: sign-in                    | 3     | wrong password, locked out, keyboard only                         |
| Admin: review queue and Matches   | 3     | decide ten Matches quickly; Undo                                  |
| Admin: Sources and "Sync now"     | 3     | start a sync, see it finish or fail                               |
| Admin: zero-day labels            | 3     | add one with proof, remove it                                     |
| Admin: Catalog editor             | 3     | open, change, see the importer's problems, save                   |
| Admin: Suggestions                | 3     | accept into the editor, reject                                    |
| Admin: threat mentions, relations | 3     | review a mention, add and remove a relation                       |
| Admin: audit log                  | 3     | find who changed what                                             |

## Left for stages 2 and 3

- Replace Tailwind's `text-xs` and `text-sm` (about 27 files) with `text-dense` and `text-body`.
- Replace the `·` meta strings and pill badges with plain text and the severity shape.
- Done in stage 2a (ADR-0070): the Advisory page answer block, the product page body, Zero-Day and Fix-this-first copy, `/exploited`, `/this-week`, `/fix-first`, and the Advisory list's count and sort. Left: `text-xs` and `·` outside those pages; `/ecosystems`, `/status` and feeds.
- A favicon (the site has none; browsers ask for `/favicon.ico` and get 404).
- Every Admin screen: done in stage 3 (ADR-0069): six tabbed pages, Needs attention first.
