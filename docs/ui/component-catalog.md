# Component catalog

One entry per shared component in `apps/web/src/ui/` (ADR-0056): what it is for, its variants and where it is used. Add an entry in the same PR as a new component. Tokens live in `apps/web/src/styles.css`; their contrast is checked by `apps/web/src/token-contrast.test.ts`.

## Primitives

| Component (file)                   | Purpose                                                                                                                 | Variants and states                                                                                                                        | Used in                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `Card` (`card.tsx`)                | The one bordered box on the surface colour. `cardClass(variant)` gives the same look to a link that is itself the card. | `default`, `compact`, `interactive` (hover border; use through `cardClass` on a `Link`), `subtle` (page-coloured). `as` picks the element. | Advisory page sections and raw records; Categories index cards; About Source entries                         |
| `Button` (`button.tsx`)            | An action. With `href` it renders an `<a>`, because going somewhere is not an action.                                   | `outline`, `quiet`; `pressed` (`aria-pressed`), `loading` (`aria-busy`, clicks ignored), `disabled`                                        | Follow button, Following page Export and Import, Advisory page copy button, "Try again" and "Show more"      |
| `IconButton` (`icon-button.tsx`)   | A button with only an icon. `label` is required and is the accessible name.                                             | `disabled`                                                                                                                                 | Theme toggle, Following page unfollow `×`                                                                    |
| `TextInput` (`text-input.tsx`)     | A one-line text field.                                                                                                  | `invalid` (`aria-invalid`), `disabled`                                                                                                     | Not used yet (arrives with Suggest and Admin)                                                                |
| `SearchInput` (`search-input.tsx`) | A search field with a magnifier; `aria-label` is required.                                                              | `disabled`                                                                                                                                 | Not found page, About Source filter (the ⌘K palette keeps `cmdk`'s input)                                    |
| `Select` (`select.tsx`)            | A native `<select>`.                                                                                                    | `invalid`, `disabled`                                                                                                                      | Filter sidebar and sheet (Category, Source)                                                                  |
| `Checkbox` (`checkbox.tsx`)        | A checkbox with its visible label.                                                                                      | `disabled`                                                                                                                                 | Filter sidebar and sheet                                                                                     |
| `Switch` (`switch.tsx`)            | An on/off setting that applies at once (`role="switch"`).                                                               | `checked`, `disabled`                                                                                                                      | Not used yet (accounts and alerts, later)                                                                    |
| `Badge` (`badge.tsx`)              | The layout badges share: one line, shape or icon then word. No meaning of its own.                                      | `plain`, `muted`, `inverse` (the Exploited pill)                                                                                           | `SeverityBadge`, `BulletinLabel`, `ExploitedBadge`                                                           |
| `Chip` (`chip.tsx`)                | A small label. Static, or a toggle button when given `onClick`.                                                         | `mono`, `pressed`, `trailing` slot for a control inside                                                                                    | Product chips on Category page, Identifiers on Product page, followed Products and Vendors on Following page |

## Layout

| Component (file)                         | Purpose                                                                                              | Used in                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `PageContainer` (`page-container.tsx`)   | The `<main>`: widest content width and side padding.                                                 | Site layout (`app-router.tsx`)                              |
| `PageHeader` (`page-header.tsx`)         | One `<h1>`, an optional line above it (`eyebrow`), content under it and page `actions` on the right. | Advisory, Product, Category, Categories and Following pages |
| `PageSection` (`page-section.tsx`)       | A titled block without a box; put a `Card` inside for a boxed one.                                   | Product page Feeds                                          |
| `SectionHeading` (`section-heading.tsx`) | An `<h2>` for a section, or an `<h3>` (`level={3}`) for a muted group inside it.                     | Advisory page                                               |
| `Breadcrumbs` (`breadcrumbs.tsx`)        | "Categories / CMS / WordPress": typed links, the last crumb is `aria-current="page"`.                | Advisory, Product and Category pages                        |

## Page states (`page-states.tsx`, ADR-0058)

A query result always renders one of these, never nothing. Checks for each: the retry is a `Button` reached by Tab with the global focus ring, at least 32 px high; both themes use token colours only; blocks fit a 360 px screen.

| Component                                       | Shows                                                                               | Announced as               | Used in                                                |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------ |
| `SkeletonRows`, `SkeletonPage`, `SkeletonCards` | Loading, at the real size (rows are two lines high on phones)                       | `status`, "Loading"        | Lists, detail pages, Categories grid, page code load   |
| `EmptyState`                                    | Succeeded with nothing: why                                                         | plain text                 | Lists, Categories, About, raw records                  |
| `ErrorState`                                    | A plain message and "Try again"; on a 429, when to try again (`Retry-After`)        | `alert`                    | Every request, and a page that fails to load           |
| `NotFoundState`                                 | Unknown address, slug or ID: an Advisory search and links to Categories and Latest  | `h1` "Not found", `search` | `NotFoundPage`                                         |
| `PartialNotice`                                 | Names the parts that did not load and retries them; nothing when all or none failed | `status`                   | Latest and Following                                   |
| `OutdatedNotice`                                | A refresh failed; the earlier data stays                                            | `status`                   | Lists, stat tiles, `QueryState`                        |
| `QueryState`                                    | One query's loading, not found, error and outdated states around its data           | as above                   | Advisory, Product, Vendor, Category, Categories, About |

The stat tiles have their own loading ("–") and "Unavailable" looks in the same space.

## Responsive patterns (ADR-0058)

- **Wide table:** scrolls sideways in a focusable, named region with a sticky first column. Used by the Product Coverage table.
- **Newest Bulletins:** a side column from `xl` (80 rem); below that, an "Advisories | Bulletins" tab kept in the URL (`?tab=bulletins`), on Latest and Following.

## Shell and filters (ADR-0057)

| Component (file)                                      | Purpose                                                                                         | Variants and states                                     | Used in                                               |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------- |
| `SiteHeader` (`site-header.tsx`)                      | Brand, primary navigation, search, theme. The current page has `aria-current` and an underline. | From 768 px: navigation in the bar. Below: menu button. | Site layout                                           |
| `CategoriesMenu` (`categories-menu.tsx`)              | The desktop "Categories ▾" popover.                                                             | Marked current on Category pages                        | `SiteHeader`                                          |
| `CategoryMenuList` (`category-menu-list.tsx`)         | Filter box and the Category tree, two levels, each parent opens with its own button.            | Loading, error, filtered                                | `CategoriesMenu`, `NavigationDrawer`                  |
| `NavigationDrawer` (`navigation-drawer.tsx`)          | The phone menu: modal dialog with focus trap, Escape, close button, focus return.               | Open, closed                                            | `SiteHeader`                                          |
| `SiteFooter` (`site-footer.tsx`)                      | Description, About and Sources links, freshness line, NVD notice.                               | Current, partial, stale, unknown, never synced          | Site layout                                           |
| `FreshnessBanner` (`freshness-banner.tsx`)            | Quiet `role="status"` line naming how many Sources are behind.                                  | Partial, stale; otherwise absent                        | Site layout                                           |
| `FilteredAdvisoryList` (`filtered-advisory-list.tsx`) | The one filter layout of an Advisory list: sidebar or sheet, chips, "Reset filters", list.      | `showCategory`                                          | Latest, Following, Category, Product and Vendor pages |
| `FilterSidebar` (`filter-sidebar.tsx`)                | The filter controls; reads filters, reports changes.                                            | `showCategory`                                          | `FilteredAdvisoryList`, `FilterSheet`                 |
| `FilterSheet` (`filter-sheet.tsx`)                    | Phone bottom sheet with a draft: "Apply", "Reset", close discards.                              | Button shows the active count                           | `FilteredAdvisoryList`                                |
| `FilterGroup` (`filter-group.tsx`)                    | A fieldset with its legend.                                                                     |                                                         | `FilterSidebar`                                       |
| `FilterChip` (`filter-chip.tsx`)                      | One active filter; pressing it removes it.                                                      |                                                         | `FilteredAdvisoryList`                                |

`usePhoneOverlay` (`use-phone-overlay.ts`) holds the open state of the drawer and sheet: both close when the address changes or the window passes 768 px.

## Domain components (existing, unchanged meaning)

| Component                                                                                                                                             | Purpose                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SeverityBadge`, `BulletinLabel`                                                                                                                      | Severity as a shape and a word, never colour alone; built on `Badge`.                                                                                    |
| `ExploitedBadge`                                                                                                                                      | Listed in CISA KEV; the `inverse` Badge, no severity colour.                                                                                             |
| `FollowedList` (`followed-list.tsx`)                                                                                                                  | Followed Products or Vendors, each a link with an unfollow button: chips, or a compact list past 20; marks one no longer tracked. Following page.        |
| `VendorFixPanel` (`vendor-fix-panel.tsx`)                                                                                                             | CSAF and MSRC remediations grouped by kind, with the vendor's product names and Source; nothing when empty. Advisory page; for the Product page's Fixes. |
| `LifecycleSummary`, `RecentReleases` (`lifecycle-summary.tsx`)                                                                                        | Latest version, supported cycles and every cycle's dates on request; the recent releases. Nothing without lifecycle data. Product page.                  |
| `ProductStats` (`product-stats.tsx`)                                                                                                                  | A Product's Advisories counted: share Exploited, by severity, per year. Nothing without Advisories. Product page.                                        |
| `ProductFixesList` (`product-fixes-list.tsx`)                                                                                                         | A Product's Advisories with each Source's affected and fixed versions and Patch links, paged. Product page's Fixes tab.                                  |
| `SourceStatus`                                                                                                                                        | A Source's health as a shape and a word.                                                                                                                 |
| `AdvisoryRow`, `BulletinRow`, `AdvisoryList`, `StatTiles`, `PageTabs`, `FollowButton`, `ExternalLink`, `RelativeTime`, `SearchPalette`, `ThemeToggle` | Documented in the root README's "Where everything is". Their move onto the families above continues in later UI steps.                                   |

## Not built yet

`RecordList`, `DataTable`, `Pagination`, `StatCard`, `StatGrid`, `Sparkline`, `MetadataList`, `Timeline`, `ProductCard`, `CategoryCard`, `CoverageBadge`, `ConfidenceBadge` and `SourceCoverageTable` (ADR-0056's data display and domain families) come with the page steps that need them.
