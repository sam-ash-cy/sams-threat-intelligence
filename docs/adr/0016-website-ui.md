# Website UI: a calm, dense advisory reader

Status: Accepted; superseded in part by ADR-0074 (the greys-and-one-blue look, the dark theme and toggle, the severity shapes and the top bar). Its layout grid and the rule that severity never relies on colour alone stay. Before that: ADR-0049's navy look and sidebar were rejected, and only that ADR's home and Product page order applies; ADR-0050 details the server-rendered `<head>`; ADR-0051 widens `/admin`. Amended 2026-12-20: the light accent (was `#257de0`) and both borders (were `#c2c2c2` and `#474747`) were darkened just enough to meet WCAG 2.2 contrast, 4.5:1 for link text and 3:1 for control borders (1.4.3, 1.4.11), checked by `token-contrast.test.ts`.

Visitors come to do three things: see what is new, check one Product, and read one Advisory. The design is built for scanning many rows quickly, for trust (where did this come from, and how fresh is it?) and for calm. Security sites tend to shout; this one does not.

## Inspiration

- **Structure: the GitHub Advisory Database** (`github.com/advisories`). A list of advisories with a filter sidebar; one row per advisory showing severity, ID, title, package and date; a detail page with affected versions, severity breakdown and references. People who track vulnerabilities already know this layout.
- **Style: Vercel's Geist design system** (`vercel.com/geist`). Neutral greys, high contrast, 1 px borders instead of shadows, tight and consistent spacing, and the Geist Sans and Geist Mono typefaces (open source under OFL-1.1, from the `geist` npm package).

We borrow layout patterns and principles, not logos, names or copied components. The site has its own name and its own components.

All IDs, scores and dates in the wireframes below are made-up examples.

## How it should feel

1. **Calm.** The interface is grey, and colour is reserved for severity and the Exploited badge. No red banners, no "hacker" imagery, no animation longer than a 150 ms fade.
2. **Dense and easy to scan.** One line per Advisory, rows about 40 px tall, IDs in monospace and dates aligned right. A laptop screen shows 20 or more rows at once.
3. **Newest first, always.** Every list sorts by published date, newest first (ADR-0008).
4. **Shows its sources.** Every Advisory lists its Sources, every page footer says when data was last synced, and a Product that is not covered says so.
5. **Fast.** Skeleton rows instead of spinners, no layout shift, and ⌘K finds anything.
6. **No account needed** (ADR-0015).

## Navigation

A sticky top bar, 56 px tall:

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ ◆ Threat Intel   Latest   Categories ▾   Following   About    [ Search…  ⌘K ]  ◐  │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- **Categories ▾** opens a menu of every Category with a filter box at the top and a Product count beside each. This is the "pick a topic from a dropdown" route.
- **Search** (⌘K, or `/`) opens a command palette across Products, Categories and Advisory IDs. Typing or pasting a CVE ID jumps straight to that Advisory, through any of its Aliases. Pressing Enter with no exact hit opens the full results page.
- **Breadcrumbs** on Product and Advisory pages, e.g. `Categories / CMS / WordPress / CVE-2026-00002`.
- **Keyboard:** `j`/`k` move through rows, Enter opens, `f` follows the current Product, Esc closes menus.
- **Admin** appears in the top bar only when the Admin is signed in.
- **On a phone** (under 768 px): the top bar shrinks to name, search and a menu button. The filter sidebar becomes a bottom sheet ("Filters (3)"), and rows become two-line cards.

## Pages

### Latest: `/`

The home page answers "what's new?".

```
┌ New this week ─┐┌ Critical ──────┐┌ Newly exploited ┐┌ Bulletins ─────┐
│ 142   ▲ 12%    ││ 9      ▼ 3     ││ 4      ▲ 2      ││ 17             │
│ ▁▂▃▂▅▃▆▅▇▆▅█   ││ ▁▁▂▁▃▂▂▁▄▂▃▂   ││ ▁▁▁▂▁▁▁▃▁▁▂▁    ││ ▂▃▂▄▃▃▅▄▃▄▅▄   │
└────────────────┘└────────────────┘└─────────────────┘└────────────────┘
 [ Everything | Following ]                                      Synced 12 min ago
┌ Filters ──────┐ ┌─────────────────────────────────────────────────────────────┐
│ Severity      │ │ ◆ Critical 9.8  CVE-2026-00001   PHP – memory corruption…  PHP │
│ ☑ Critical 9  │ │ ▲ High 8.1      CVE-2026-00002   Example Plugin ≤ 2.3.1… WP │
│ ☑ High 31     │ │ ▣ Bulletin      php.net          PHP 8.x.y released       PHP │
│ ☐ Exploited   │ │ ● Medium 5.4    GHSA-xxxx-…      Query injection in …     Lar… │
│ Published     │ │ …                                                            │
│ ○ 24h ● 7d …  │ └─────────────────────────────────────────────────────────────┘
└───────────────┘
```

- **Four stat tiles:** new Advisories, Critical, newly Exploited and Bulletins, each over the last 7 days. Each tile shows the change against the previous 7 days and a 12-week sparkline.
- **"Everything | Following"** switches between the whole Catalog and the visitor's followed Products.
- **The list** of Advisories and Bulletins, with the filter sidebar.
- On screens 1280 px and wider, a right-hand column shows the newest Bulletins.

### Categories: `/categories` and `/categories/:slug`

- **The index** is a grid of cards. Each card shows the name, Product count, new Advisories in 30 days and a sparkline.
- **A Category page** shows the Category's name, its Products as chips (clicking one filters the list), and the list of everything for those Products, with tabs for Advisories and Bulletins.

### Product: `/products/:slug`

The header shows the name, its Categories, its Identifiers as monospace chips, and a Follow button. Three tabs sit below:

- **Advisories:** the list, filtered to this Product.
- **Bulletins:** from this Product's feeds.
- **Coverage:** every Source with its status (working, failing or needs a key), when it last synced, and which Identifier it matches on. If no Source works, a banner says the Product is not covered, and why.

### Advisory: `/advisories/:id`

`:id` is the CVE ID when there is one, otherwise the GHSA or other ID; every Alias redirects here.

```
◆ Critical 9.8 (CVSS 4.0)   ■ Exploited, added to KEV 2026-12-15
Memory corruption in the example component
CVE-2026-00001 · GHSA-xxxx-xxxx-xxxx ⧉            Published 2026-12-02 · Updated 2026-12-10
┌ Description ─────────────────────────────────┐ ┌ Affects ───────────────────────┐
│ …                                            │ │ PHP (exact: GitHub repository) │
├ Affected versions (as published) ────────────┤ ├ Sources ───────────────────────┤
│ php-src  8.4.0 – 8.4.x,  8.5.0 – 8.5.y       │ │ CVE List ↗  GitHub (CC BY) ↗   │
├ References ──────────────────────────────────┤ │ NVD ↗       CISA KEV ↗         │
│ Advisory · Patch · Exploit · Other           │ ├ Timeline ──────────────────────┤
└──────────────────────────────────────────────┘ │ Published, NVD scored, KEV     │
  ▸ Raw source records (4)                       └────────────────────────────────┘
```

- **Header:** severity with score and CVSS version, the Exploited badge with the date it was added to KEV, the title, all Aliases (monospace, with a copy button), and the published and updated dates.
- **Main column:** the description, the affected version ranges exactly as published (ADR-0011), and the references grouped as Advisory, Patch, Exploit and Other.
- **Sidebar:** the Products it affects, each showing how it was matched (exact, name or possible; ADR-0005), its Sources with links and licence notes (ADR-0014), and a timeline.
- **At the bottom:** a collapsed "Raw source records" section, for anyone who wants to check our work.

### Following: `/following`

The Latest view, limited to followed Products, plus a way to manage the list. The list can be exported and imported as a file, because it lives only in the browser.

### Suggest a Product: `/suggest`

- A form with the name and the kind of Product (package, WordPress plugin or theme, or other).
- A live Identifier lookup offers matches from NVD's CPE search, OSV packages and CVE vendor/product names.
- If the Product is already tracked, the form says so and links to it.

### About and sources: `/about`

What the site is, how matching works in plain words, every Source with its terms and attribution (ADR-0014), and the NVD notice.

### Admin: `/admin`

Function over form, built from the same components:

- **Catalog editor:** Products, Categories, Identifiers and feeds.
- **Suggestion queue.**
- **Source health:** last Sync, errors, rate-limit headroom and a "sync now" button.
- **Merges to check:** flagged merges (ADR-0007).
- **Possible missing matches:** recent CVEs that nearly match a Product (ADR-0005).

## The Advisory row

The fixed order is: severity, ID, title, Product chips, Exploited badge, time.

```
▲ High 8.1  CVE-2026-00002  Example Plugin ≤ 2.3.1 – Unauthenticated SQL injection  [WordPress plugins]  ■ Exploited  2 h ago
```

- The **ID** is in monospace. The **title** is cut short with an ellipsis when it doesn't fit.
- **Product chips:** at most two, then "+3".
- **Time** is relative, with the exact date on hover, in fixed-width digits.
- The whole row is one link.
- A **Bulletin** row shows a neutral "Bulletin" label where the severity would be, and the feed's name where the ID would be.

## Filters

The filter sidebar is 240 px wide:

- **Severity:** checkboxes with counts.
- **Exploited only.**
- **Published:** 24 h, 7 d, 30 d, 90 d or a custom range.
- **Category, Product and Source.**
- **"Include possible matches":** off by default.

Every filter lives in the URL, so any view can be bookmarked or shared.

## Visual system

All values are CSS variables. Light and dark modes are both designed, not one inverted from the other. The default follows the operating system, and a toggle remembers the visitor's choice.

| Token                                  | Light     | Dark      |
| -------------------------------------- | --------- | --------- |
| Page background                        | `#f9f9f9` | `#0b0b0b` |
| Surface (cards, rows)                  | `#ffffff` | `#191919` |
| Hairline / divider                     | `#e7e7e7` | `#303030` |
| Border                                 | `#909090` | `#656565` |
| Primary text                           | `#191919` | `#efefef` |
| Secondary text                         | `#666666` | `#9c9c9c` |
| Accent (links, focus ring, sparklines) | `#2273ce` | `#338ced` |

### Severity

Severity uses a fixed set of status colours. Each colour is shown only as a small shape, followed by the label in normal text colour. Writing white text on a fill would fail contrast for High and Medium, and a shape plus a word means colour is never the only signal.

| Severity | Shape | Colour              |
| -------- | ----- | ------------------- |
| Critical | ◆     | `#dc3c3d`           |
| High     | ▲     | `#f18a59`           |
| Medium   | ●     | `#fbb315`           |
| Low      | ○     | secondary text grey |
| Unscored | –     | outline only        |

### Other elements

- **Exploited badge:** a solid pill in primary text colour with surface-coloured text and an icon. It deliberately uses no severity colour, so it stands out without competing with severity.
- **Type:**
  - Geist Sans: 14 px body, 13 px in dense rows, and 20, 24 and 32 px headings.
  - Geist Mono: for IDs, versions, Identifiers and scores.
  - Fixed-width digits for counts and dates.
- **Spacing and shape:** a 4 px grid, 6 px corner radius and 1 px borders. Shadows only on menus and popovers.
- **Icons:** Lucide outline icons (ISC licence), 16 px.
- **Charts:** the MVP has only stat tiles and sparklines, drawn in plain SVG. Each is one series in the accent blue: a 2 px line with no axes, and hovering shows the week and count. A stat tile holds a label, a 32 px number, the change against the previous period, and the sparkline. No pie or donut charts.

## States

- **Loading:** skeleton rows at the real row height, so nothing jumps.
- **Empty:** says why, and what is watching. For example: "No Advisories for Laravel in the last 30 days. Watched through OSV, GitHub Advisories and the CVE List; last synced 8 min ago."
- **Source failing:** a page is never blanked. The last good data stays, and the Coverage tab and Admin page show "NVD failing since 14:02".
- **Stale:** if the newest Sync is more than twice its interval old, a quiet banner appears on every page.

## Accessibility

Target WCAG 2.2 AA:

- Severity is never shown by colour alone.
- A visible 2 px focus ring in the accent colour.
- Everything works by keyboard.
- Respects reduced-motion and forced-colours settings.
- Proper table headers.
- Click targets at least 24 px.

## Building blocks

- **App:** React with Vite (ADR-0001).
- **Styling:** Tailwind CSS, mapped to the tokens above.
- **Behaviour without a look:** Radix UI primitives for menus, dialogs, tabs and popovers. They handle accessibility, and the styling stays ours.
- **⌘K palette:** `cmdk`.
- **Routing and data:** TanStack Router (typed routes, with filters kept in the URL) and TanStack Query (caches API responses).
- **Font and icons:** the `geist` font package and `lucide-react` icons.

Components live in `apps/web/src/ui`, named after the domain: `AdvisoryRow`, `BulletinRow`, `SeverityBadge`, `ExploitedBadge`, `ProductChip`, `StatTile`, `Sparkline`, `FilterSidebar`, `SourceStatus`.

## Considered options

- **OSV.dev's style.** Very clean, but too sparse for a feed you scan daily.
- **A "security operations centre" look** (dark neon, world maps, gauges). Rejected: busy, it hides the list that matters, and it dates quickly.
- **A component kit with its own look** (Material UI, Bootstrap). Rejected: hard to bend toward this calm, dense style. Radix primitives plus our own tokens give full control.

## Consequences

- **Search engines and link previews:** the site renders in the browser, so they see little. Before or soon after the public launch, the server should fill in the page title and description for Product and Advisory pages, so shared links preview properly.
- **Changing style later:** a different style means new tokens and a few components, not a new page structure.

## Security

No `dangerouslySetInnerHTML` without a reviewed sanitiser (enforced by lint), a strict Content-Security-Policy, and raw Source Records rendered as escaped text. See ADR-0022.
