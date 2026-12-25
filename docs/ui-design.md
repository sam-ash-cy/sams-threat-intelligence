# Website design

How the website looks and is organised, what is planned, and the walkthrough every UI change repeats. ADR-0074 decides the look (it supersedes part of ADR-0016 and ADR-0068); this file explains it and says how to build a page. Code names follow CONTEXT.md; screen text uses plain words (ADR-0068).

## Direction

A reference site, read in a hurry by people who run software. Each page says what it is and what to do in a dark band at the top, then gives a light, dense working area.

- **Navy top, light body.** The header and each page's hero are navy (`#0B1220`). The body is `#F4F6FA` with white cards. Light only, no theme switch.
- **One accent.** `#1D5BFF` is links, the current choice, focus and the primary button. Nothing else is blue except the low-severity square.
- **Colour has one meaning each.** Red only for exploited, critical or failing. Green only for fixed or working. Amber only for warnings. No gradients, no coloured glows, no purple or cyan.
- **IBM Plex Sans** for text, **IBM Plex Mono** for CVE IDs, scores, versions and counts. Self-hosted, no CDN.
- **Hairlines and soft neutral shadows.** 1 px borders separate things; cards may lift with `shadow-raised`; only floating layers use `shadow-overlay`.
- **Sentence case everywhere.** One eyebrow line above a hero's title is the only small label over a heading.
- **Dense, not cramped.** 14 px body, 13 px for list meta, 24 px tap targets at minimum, 46 px for hero buttons.
- **Plain words.** "News", not Bulletins; "tracked products", not the Catalog; "data sources", not Sources.

## Tokens

All tokens are CSS variables in `apps/web/src/styles.css`, exposed to Tailwind through `@theme`. `token-contrast.test.ts` checks every text and shape pairing against WCAG AA, and that no gradient or dark theme comes back.

| Token                                    | Value                           | Use                                               |
| ---------------------------------------- | ------------------------------- | ------------------------------------------------- |
| `page`                                   | `#f4f6fa`                       | the body behind everything                        |
| `surface`, `surface-sunken`              | `#ffffff`, `#f7f9fc`            | cards, menus, inputs; hover and table header      |
| `hairline`, `divider`                    | `#dde3ee`, `#edf1f7`            | card edges; lines between rows                    |
| `border`                                 | `#7a8599`                       | control edges (3:1)                               |
| `text`, `text-secondary`                 | `#0b1220`, `#4a5568`            | body text; meta: dates, sources, counts           |
| `accent`, `accent-hover`                 | `#1d5bff`, `#0b3fd1`            | links, focus ring, current state, primary button  |
| `exploited`, `fixed`, `warning`          | `#e0294a`, `#06735a`, `#8a6a00` | the Exploited tag and red button; Fixed; warnings |
| `navy`, `navy-raised`, `navy-control`    | `#0b1220`, `#131c2e`, `#1b2537` | header and hero; stat tiles; search box on navy   |
| `navy-line`                              | `#2c3a52`                       | borders on navy                                   |
| `on-navy`, `on-navy-secondary`           | `#ffffff`, `#b8c2d6`            | text on navy                                      |
| `on-navy-critical`, `-warning`, `-fixed` | `#ff6b82`, `#ffb547`, `#2bd4a4` | stat tile numbers on navy                         |

`inverse` and `on-inverse` are the pressed state of toggle buttons and the directory's current letter. A segmented control's chosen option is filled `accent` with bold `on-navy` text, never a faint shade alone. Every enabled control that can be pressed shows the pointer cursor (set once in the base CSS). Filters that take several values (Source, News's Posted by) are checkboxes.

Type: `text-dense` 13, `text-body` 14, `text-lead` 16, `text-heading` 18, `text-title` 24, `text-display` 32, `text-hero` 38 (px). Radius: `rounded-tag` 6, `rounded-control` 10, `rounded-button` 12, `rounded-card` 16, `rounded-pill`. Space: `target` 1.5 rem (the smallest tap target), `control` 2.375 rem, `button` 2.875 rem. Width: `max-w-page` 85 rem. Layers: `z-sticky` for the header, `z-dialog` for menus, drawer and the skip link.

## Severity scale

Severity is a **coloured square holding the CVSS score** (`SeverityScore`). The number reads without colour; the word is the square's tooltip and its screen-reader text, so severity never relies on colour alone.

| Severity | Score      | Square                 |
| -------- | ---------- | ---------------------- |
| Critical | 9.0 and up | red `#c4213f`          |
| High     | 7.0 and up | orange `#b85c00`       |
| Medium   | 4.0 and up | amber `#8a6a00`        |
| Low      | above 0    | low blue `#4a6fa5`     |
| Unscored | none       | grey `#eef1f6`, a dash |

White text on each coloured square reaches 4.5:1; each square reaches 3:1 against `page` and `surface`.

## How to build a page

Every redesigned page has the same parts, in this order. The home page (`pages/latest-overview.tsx`, `pages/latest-page.tsx`) is the worked example.

1. **`PageContainer`** is the page's `<main>`. Put `PageHero` as its first direct child: the hero breaks out to the full width itself.
2. **`PageHero`** says what the page is and what to do:
   - `crumbs` (from `Breadcrumbs`) and `eyebrow`, one short line each, both optional;
   - `title` (the page's only h1) and `description`, one paragraph;
   - `actions`: the page's key actions as `buttonClass("primary" | "red" | "on-dark", "large")` links or `Button`s. Red only for an exploited action. At most three;
   - `stats`: up to four `HeroStat` tiles. Each counts something real and links to the list it counts. `tone` is `red` for exploited or critical, `green` for working, `amber` for a warning, or none;
   - `art`: `<HeroArt glyph="…" />` with a glyph from `HERO_GLYPHS`, or the home page's radar. It is decoration and shows from 1024 px.
3. **The working area** below the hero. A list of Advisories is `FilteredAdvisoryList`: the left `FilterPanel` (from 1024 px, the bottom sheet below), then `AdvisoryList`, which draws the `Toolbar` (count, sort, active filters, Export CSV), the `AdvisoryTable` rows and the `Pager`. Pass a page's own control (such as Everything or Following) as `panelExtra`.
4. **Other content** goes in `Card`s and `PageSection`s with `SectionHeading`s. Use `PageTabs` when a page has sections that each need their own address.
5. **Icons** come from `ui/icons.tsx` (or Lucide for Category icons). Icons are `aria-hidden` and always sit beside a word.

Rules for every page:

- Use real data only. A hero tile or column with nothing behind it in the API or the database is left out, not faked.
- Keep every feature the page had; move it, never drop it silently.
- Red, green and amber only with their meaning. No gradients and no new colours: add a token to `styles.css` and a pairing to `token-contrast.test.ts` if one is truly needed.
- Every control has a visible label, a focus ring and works from the keyboard. At 375 px there is no horizontal scroll.
- One component per thing: when a new one replaces an old one, delete the old one and move its callers.

## Pages and navigation

Header, left to right at 1024 px and wider: **Advisories** (`/`), **Exploited**, **Products**, **Vendors**, **Categories** (`/categories`), **Threats** (`/threat-profiles`), **News**, **Following**; then a plain search field that opens `/search` (`/` focuses it). Below 768 px the field moves into the menu drawer; below 1024 px the links do, with the Category tree, Package ecosystems and About. Footer: About, Data sources and status, Suggest a product, Package ecosystems, Threat profiles, Privacy, Terms of use and the freshness line. The NVD notice is shown once, on `/about`, and in the terms. No link or text a visitor sees names the Admin. A small toast at the bottom right confirms an action (follow, copy, download, suggestion sent, Admin saves) or says it failed.

| Page                                    | Status                 | Nav slot                                                                              |
| --------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| `/` Advisories                          | built, reordered       | header, first                                                                         |
| `/products`, `/vendors`                 | built (stage 1)        | header, after Advisories                                                              |
| `/news`                                 | built (stage 1)        | header, after Categories                                                              |
| `/exploited`                            | built (stage 2a)       | header, second (after Advisories); the home page's "newly known to be exploited" link |
| `/this-week`                            | built (stage 2a)       | not in the header; the home page's "In the last 7 days" sentence links to it          |
| `/ecosystems`, `/ecosystems/:name`      | built (stage 2b)       | footer, "Package ecosystems", and the menu drawer                                     |
| `/watchlist`                            | exists as `/following` | header "Following"; no new page, `/watchlist` may redirect to it                      |
| `/status`                               | built (stage 2b)       | footer, "Data sources and status"; the freshness banner and `/about` link to it       |
| Atom feeds (product, vendor, exploited) | built (stage 2b)       | a "Feed" link in each page's header actions, and `<link rel="alternate">`             |
| `/fix-first`                            | built (stage 2a)       | not in the header; linked from the home page, product pages and Following             |
| `/privacy`, `/terms`                    | built                  | footer, "Privacy" and "Terms of use" (ADR-0077)                                       |

- **`/exploited`**: known-exploited Advisories, newest first, by the date CISA KEV added them, with the Admin's zero-day labels and their proof. Its rule is stated in one sentence above the list.
- **`/fix-first`**: the whole Fix this first list, for what the visitor follows or every tracked product, or one product, vendor or category from the URL, with the ranking rule in words above it (ADR-0070).
- **`/this-week`**: the last 7 days in three short lists (newly exploited, new critical, new news), each linking to its full filtered list.
- **`/ecosystems/:name`**: npm, PyPI, Maven, Go, crates.io and the rest from OSV data; the latest Advisories for packages in that ecosystem.
- **`/status`**: every Source with its last Sync, health (shape and word) and terms. No secrets and no internal error text.
- **Feeds**: Atom only, the 50 newest Advisories of the page they mirror, linked from it (ADR-0071).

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
| Admin: Suggestions                | 3     | accept into the editor, reject one, reject the selected ones      |
| Admin: merge conflicts and skips  | 3     | resolve or dismiss one, each asked first                          |
| Admin: threat mentions, relations | 3     | review a mention, add and remove a relation                       |
| Admin: audit log                  | 3     | find who changed what                                             |

## Stages 2 and 3 (done)

- Done: Tailwind's `text-xs` and `text-sm` are replaced with `text-dense` and `text-body`, and no `·` meta strings are left (stage 2a, ADR-0070, then the code cleanup).
- Every Admin screen: done in stage 3 (ADR-0069): six tabbed pages, Needs attention first. The redesign makes them nine tabs, one per queue (ADR-0075).
