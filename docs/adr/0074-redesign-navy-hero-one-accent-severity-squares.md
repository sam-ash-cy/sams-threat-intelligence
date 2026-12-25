# Redesign: navy hero, one accent, severity squares

Status: Accepted; its pager and its rejection of numbered pages are superseded by ADR-0079. Supersedes in part ADR-0016 (its "greys and one blue" look, its dark theme and toggle, and its severity shapes) and ADR-0068 (its home page order and header links). Keeps ADR-0016's layout grid and the rule that severity never relies on colour alone, ADR-0068's IBM Plex type, plain words and tab titles, and ADR-0056's one shared UI layer. ADR-0049's navy look was rejected for being loud and dark throughout; this decision keeps navy to the header and each page's top band, over a light body.

## Context

The site read as a calm grey manual, but its pages were hard to tell apart. The key actions of a page (Fix this first, Exploited, Follow) sat below lists or in text links, and the filters were a column of checkboxes that did not say how many rows each would leave. Severity was a small shape plus a word, which scans slowly in a long list. The owner's design (`preview/Final.html` and `gen.mjs` in the design folder) sets one look for every page: a dark band at the top that says what the page is and holds its actions, then a light working area with a left filter panel and a table.

## Decision

- **Look.** A navy header and page hero (`#0B1220`) over a light body (`#F4F6FA`) with white cards. One accent, `#1D5BFF`, for links, the current choice, focus and the primary action. Light only: the dark theme and its toggle are removed.
- **Colour has one meaning each.** Red only for exploited, critical or failing. Green only for fixed or working. Amber only for warnings. No gradients, no coloured glow shadows, no purple or cyan. Shadows are neutral and few (`shadow-raised`, `shadow-overlay`).
- **Severity is a square with the score.** 9.0 and up red, 7 and up orange, 4 and up amber, above 0 a low blue, none grey. The number reads without colour; the word is in the square's tooltip and screen-reader text. `token-contrast.test.ts` checks every pairing.
- **Page hero.** Every redesigned page starts with `PageHero`: crumbs, an eyebrow, the h1, one paragraph, the page's key actions as large buttons, up to four stat tiles that each link to the list they count, and a decorative glyph from one set.
- **Filters in a left panel** from 1024 px (`FilterPanel`): severity buttons that show how many Advisories each would leave with every other filter on, a segmented "published" control, switches, Category, Source and Reset. Below 1024 px the same panel opens as the bottom sheet.
- **Lists are tables with a toolbar and a pager.** `Toolbar` shows the count, the sort, active filters and Export CSV; `AdvisoryTable` is one row link per Advisory (score, ID and title, Product, Exploited, Fix, date) that stacks into a card below a 768 px container; `Pager` says "Showing 1–N of M" and adds the next page.
- **Header and footer.** Header: Advisories, Exploited, Products, Vendors, Categories, Threats, News, Following, and the search palette with its shortcut. About and Package ecosystems move to the footer and the phone menu. Footer: About, Data sources and status, Suggest a product, Package ecosystems, Threat profiles, the freshness line and the NVD notice.
- **Home page.** The hero says "Know what’s exploited in the software you run." with this week's sentence, Fix this first, Exploited now and Follow your products, and tiles for new, critical, newly exploited and current data sources. Then the filtered Advisory list, the latest news under it, then Fix this first, categories and the official news strip. The home page no longer promises the first Advisory row in the first screen at 375 px: the hero comes first by design, and the row is one scroll down.
- **Small API addition.** `GET /api/advisories` also returns `bySeverity`, the count per severity with every filter but severity applied, for the panel's counts.

## Considered options

- **Keep both themes.** Rejected: the navy band already gives the page its dark part, and a dark body would need a second set of severity and state colours to check.
- **Numbered pages (Previous, 1, 2, 3).** Rejected for now: the list API pages by cursor and cannot step back or jump. The pager shows the range and the total instead.
- **Export CSV on the server.** Rejected for now: the browser writes the rows already loaded, and the button says so. A server export of the whole filtered set can follow if asked.

## Consequences

- Pages not yet redesigned keep `PageHeader` and `StatTiles`; they move onto `PageHero` page by page. `docs/ui-design.md` says how to build a page.
- Components replaced, not kept beside the new ones: the severity badge (now `SeverityScore`), the Exploited badge (now `ExploitedTag` and `FixedTag`), the Advisory row (now `AdvisoryTable`), the filter sidebar, filter group and checkbox (now `FilterPanel`, `SegmentedControl` and `Switch`), the Categories header menu and the theme toggle.
- The accessibility end-to-end checks run in the one light scheme.
