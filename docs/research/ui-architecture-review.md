# UI architecture review — current implementation

**Review scope:** code-level review of the current `main` branch, based on `apps/web/src/app-router.tsx`, `apps/web/src/styles.css`, `apps/web/src/ui/*`, `apps/web/src/pages/*`, `apps/web/README.md` and ADR-0016. This is not a claim that the application was run in a browser or visually tested at every viewport.

## Executive summary

The project already has a meaningful start on reusable UI: the global shell, header, footer, search palette, category menu, stat tiles, advisory and bulletin rows, filters, tabs, badges, source status, external links, relative time, follow button and loading/error states live in `apps/web/src/ui/`.

The gap is not absence of components. The gap is that the component system is only partially centralised. Some reusable concepts are shared, while page-specific markup still defines its own card surfaces, buttons, breadcrumbs, headers, spacing and layout patterns. `styles.css` provides a small set of colour/font tokens, but the full design language is still repeated through Tailwind class strings in many components and pages.

The recommended direction is to formalise the existing `ui` layer into a small design system and page-composition system, then make every current page consume it. Do this incrementally; do not rebuild the UI from scratch.

## Current structure observed

### Global shell

- `app-router.tsx` creates a shared `SiteLayout` with skip link, `SiteHeader`, one constrained `<main>` and `SiteFooter`.
- This is a good starting point: the header and footer are already global rather than copied page-by-page.
- Route content is lazy-loaded and filters/tabs are validated in the URL.

### Existing shared UI components

The current `apps/web/src/ui/` directory includes:

- SiteHeader, SiteFooter.
- CategoriesMenu, SearchPalette, ThemeToggle.
- StatTiles.
- AdvisoryList, AdvisoryRow, BulletinRow.
- FilterSidebar, PageTabs.
- SeverityBadge, ExploitedBadge, SourceStatus.
- FollowButton, ExternalLink, RelativeTime.
- SkeletonRows, EmptyState, ErrorState.
- Keyboard row navigation.

This is a sound foundation. Keep these components and improve their contracts and consistency.

## Findings and recommendations

### 1. Design tokens and global styling

**Observed:** `styles.css` centralises page/surface/border/text/accent/severity colour variables, Geist typography, focus-visible styling and reduced-motion handling. Light and dark themes are supported. Many recurring sizes and appearances still appear as arbitrary utility combinations such as `rounded-[6px]`, `min-h-8`, repeated border/surface combinations and locally composed text sizes.

**Recommendation:** expand the tokens into a complete, semantic system: colour roles, typography scale, spacing, radii, borders, surface levels, content widths, breakpoints, focus, motion and layering. Keep values in one place. Components should select documented variants rather than recreating the same class combinations. Validate the proposed navy palette against the current light/dark system and contrast requirements before changing the visual baseline.

### 2. Header and navigation

**Observed:** `SiteHeader` is a sticky top bar with brand, Latest, Categories, Following, About, SearchPalette and ThemeToggle. It currently allows items to wrap on narrow screens; the source comment explicitly says there is no phone menu button or bottom sheet yet.

**Recommendation:** retain a single global header component, but make desktop and mobile navigation intentional. Add a mobile menu/drawer or compact disclosure, keyboard support, focus management, active-route states and a clear way to reach all main areas. Do not duplicate desktop/mobile header markup across pages. As the category tree arrives, have navigation consume the data-driven navigation model instead of maintaining its own list.

### 3. Footer and data freshness

**Observed:** `SiteFooter` is already global. It shows the latest successful Source sync and the NVD non-endorsement notice, with a link to About/Sources. Its comment notes there is no stale-data banner because the API does not expose the Source sync interval.

**Recommendation:** keep the footer concise and globally shared. Define a trustworthy global freshness contract using API-provided information (e.g. newest successful sync, expected sync window or explicit stale/unknown state). Never infer staleness from a hardcoded interval. Keep legal attribution notices sourced from application configuration, not upstream content. Move detailed licences and per-source conditions to the About/Sources page.

### 4. Search and Category navigation

**Observed:** `SearchPalette` searches Advisory IDs, Products and Categories and provides a fallback search on Latest. `CategoriesMenu` filters a flat Category list and shows Product counts.

**Recommendation:** make both globally shared and driven by common data contracts. As other entity types are implemented, extend search to vendor, release, Bulletin, threat actor and malware only when those records and routes exist. Add keyboard and empty/error/loading states. Category navigation should support hierarchy, active branches and mobile presentation after the Category ADR is accepted.

### 5. Cards, panels and page scaffolding

**Observed:** there is no clear generic shared Card/PageSection/PageHeader/Breadcrumbs layer. The Category index styles each card inline. Advisory detail defines a local `card` class string and uses it for multiple sections. Product, Category and Advisory pages each hand-write breadcrumb and heading markup.

**Recommendation:** introduce a common Card/Panel primitive and composable PageContainer, PageHeader, PageSection, SectionHeading, Breadcrumbs and content-column patterns. Domain cards (ProductCard, CategoryCard, StatCard) should compose the generic surface rather than own duplicate borders/radii/padding. Keep page-level composition flexible while making global visual changes central.

### 6. Buttons and form controls

**Observed:** buttons, selects, checkboxes and search inputs are styled locally in FilterSidebar, FollowButton, SearchPalette, FollowingPage, CategoryPage and other files. The same border, radius, height and interaction conventions are repeated.

**Recommendation:** centralise Button, IconButton, Input, Select, Checkbox, Toggle and link-button variants. Standardise keyboard focus, disabled, pressed, loading and error states. Keep native controls where appropriate, but wrap their visual contract once. Do not create a button abstraction that hides required semantics.

### 7. Badges, source status and metadata

**Observed:** SeverityBadge, ExploitedBadge and SourceStatus are separate reusable components. They already preserve text/shape rather than relying only on colour.

**Recommendation:** retain their domain meanings, but formalise shared badge layout and semantic variants. Later add clearly distinct neutral badges for Coverage, confidence, AI-labelled, record type, publisher and freshness. Do not make generic Badge erase the specific logic of severity or exploitation. Keep colour as a secondary cue.

### 8. Rows, lists and tables

**Observed:** AdvisoryRow and BulletinRow repeat their overall row class/layout. AdvisoryList has a shared paging wrapper, while Product Coverage uses an inline HTML table. The Bulletin row links externally and the Advisory row links internally, so their actions differ.

**Recommendation:** introduce reusable list/table primitives and a shared record-row presentation contract. Keep AdvisoryRow and BulletinRow as specialised variants with their own cells and link semantics. Extract a reusable data table for coverage/source metadata, with deliberate mobile behaviour and accessible headers. Centralise pagination/load-more controls.

### 9. Statistics and data visualisation

**Observed:** StatTiles owns its own four-tile grid and a private StatTile/Sparkline implementation. It disappears when the stats request errors. The figures are real API data, which is good.

**Recommendation:** extract a reusable StatCard/StatGrid and a small accessible sparkline component. Keep the current compact set by default. Decide how a failed stats request is represented (e.g. show an unavailable/partial state or reserve the area) without inventing zeroes or hiding a material failure. Add other statistics only when supported by real data and useful to the visitor.

### 10. Page states

**Observed:** SkeletonRows, EmptyState and ErrorState provide shared patterns; list queries reuse them. The components are simple and appropriate.

**Recommendation:** formalise the state system for loading, empty, error, rate-limited, not found, partial data and stale/unknown freshness. Keep messages plain and safe. Use the same state patterns across page types. Avoid silently returning `null` where the absence of a section could be mistaken for missing data.

## Page-by-page review

### Latest (`/`)

**Current composition:** LatestPage delegates to AdvisoryFeedView. That view composes StatTiles, Everything/Following switch, FilterSidebar, AdvisoryList and a Newest Bulletins sidebar.

**Strengths:** clear reuse with Following; filters live in the URL; data lists are paginated; global row and state components are reused.

**Gaps/opportunities:** the page is currently advisory-first, not yet the broader product-first intelligence home. There is no prominent category discovery block or separate global search field in the page body (search is in the header). The Bulletin column is hidden below extra-large widths with no alternative presentation. The page has no Fix This First section yet. Its main structure should be documented and composed from PageSection, StatGrid, FilterPanel and shared list components.

**Direction:** retain a focused Latest page. Prioritise a real-stat summary, search access, category entry points, Fix This First when supported, and the latest intelligence list. Do not add all 16 homepage sections from the broad brief as simultaneous dashboard panels.

### Categories index (`/categories`)

**Current composition:** simple grid of Category links with a name and Product count.

**Strengths:** intentionally uncluttered; simple skeleton/error/empty handling.

**Gaps/opportunities:** no shared CategoryCard, description, hierarchy, category-kind explanation, featured state or useful coverage/content count. Four-column card layout is a page-local implementation. It assumes every Category is Product-backed.

**Direction:** use shared CategoryCard and data-driven grid/list patterns. Show the Category type and a concise explanation where useful. Support hierarchy without rendering hundreds of children in one huge grid. Counts must reflect the Category's actual type (Products, Advisories, feed items or directory content), not always Product count.

### Category detail (`/categories/:slug`)

**Current composition:** breadcrumbs, title, Product chips, URL-backed Advisories/Bulletins tabs, FilterSidebar and lists.

**Strengths:** URL state and filtering are good; Product chips provide useful navigation; shared tabs and list components are used.

**Gaps/opportunities:** it assumes one Category model: a Product list with Advisory/Bulletin tabs. It has no description, child Category navigation, Category-specific content type, Category-owned feeds or derived-filter explanation. Breadcrumb markup is duplicated.

**Direction:** render according to the four Category types. Product-backed shows Products and related intelligence; Advisory-derived shows the filtered Advisory view; Feed-backed displays its permitted news items; Directory/reference shows maintained information and links. Shared PageHeader, Breadcrumbs, Tabs, FilterPanel and Card components should be reused.

### Product detail (`/products/:slug`)

**Current composition:** breadcrumbs, product name/categories/identifiers, FollowButton, Advisories/Bulletins/Coverage tabs, FilterSidebar, lists and a custom coverage table.

**Strengths:** this is already the strongest foundation for the intended product-first direction. It has real Product identity, follow action, coverage, Advisories and Bulletins.

**Gaps/opportunities:** no description/vendor/official website, current version, supported branches, EOL/support status, release history, structured patches/remediation or Fix This First ranking. Coverage table styling/markup is local. Breadcrumbs and product header are hand-built. Current tabs may become crowded as more intelligence is added.

**Direction:** treat this as the most important page. Add concise product summary and lifecycle/version facts where reliable, then a clearly prioritised security summary, remediation/fixed versions, releases, Advisories, Bulletins and detailed Coverage. Use shared ProductHeader, StatCard, Card, DataTable, PageTabs and status/metadata components. Do not claim installed-version exposure.

### Advisory detail (`/advisories/:id`)

**Current composition:** one large page module with nested AdvisoryDetails, local `card` class, severity/exploited summary, aliases and copy action, dates, description, affected versions, grouped references, affected Products, Sources, timeline and raw source records.

**Strengths:** the page is information-rich and source-aware; reference types are grouped; raw records are collapsed and only loaded when requested; source links and attribution are present.

**Gaps/opportunities:** page is relatively monolithic, and detail panels are locally styled. It would benefit from named components and shared Cards/MetadataList/Timeline/ReferenceList/DataTable. The future EPSS, CWE, CAPEC, fixed-version and exploit evidence will need a defined information hierarchy so the page does not become an unstructured wall of detail.

**Direction:** extract focused presentational pieces such as AdvisorySummary, AliasList, DescriptionPanel, AffectedVersions, RemediationPanel, RelatedProducts, ReferenceGroups, SourcesPanel, Timeline and RawSourceRecords. Keep data fetching/orchestration at page level and keep all source facts distinct from derived/AI labels.

### Following (`/following`)

**Current composition:** browser-local followed Product list, import/export, remove controls, messages and the shared AdvisoryFeedView scoped to followed Products.

**Strengths:** consistent with no-account ADR; export/import is valuable; reuses Latest feed composition.

**Gaps/opportunities:** chips, remove buttons and import/export buttons have local styling. On smaller screens or very large Following lists, the management area may become cumbersome. The browser-only limitation needs clear wording.

**Direction:** preserve local storage and import/export. Reuse shared Button, IconButton, Chip/Tag, EmptyState and PageHeader. Consider a compact Product list/table for a larger Following collection without adding accounts prematurely.

### About and Sources (`/about`)

**Current composition:** explanation, matching rules, list of named Sources with terms/status, and NVD notice.

**Strengths:** transparency is already part of the design, source status and Terms links are shown, and matching confidence is explained.

**Gaps/opportunities:** as the source catalogue grows, a single long list will be hard to navigate. It currently primarily exposes sources with attribution metadata, rather than a richer distinction between source, route, content types and permissions. Some source-specific notices are displayed inline.

**Direction:** maintain a concise explanation of methodology, then a searchable/filterable Source directory grouped by data type or provider. Show collection method, data categories, terms/licence, attribution and known limitations where verified. Keep legal text accurate and do not infer missing permissions.

### Not Found and global page states

**Current composition:** NotFoundPage route fallback plus shared skeleton, empty and error patterns.

**Direction:** make not-found, partial data, unavailable, rate-limited and stale/unknown states consistent. Avoid displaying technical internals. Provide useful navigation back to search/categories.

## Recommended shared component inventory

| Component family    | Recommended canonical components                                                                     | Main consumers                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Global shell        | SiteHeader, PrimaryNavigation, MobileNavigation, SiteFooter                                          | All routes                                     |
| Page layout         | PageContainer, PageHeader, PageSection, Breadcrumbs, SectionHeading                                  | All pages                                      |
| Surfaces            | Card, Panel, CardHeader, CardBody                                                                    | Category, Product, Advisory, About, statistics |
| Controls            | Button, IconButton, TextInput, SearchInput, Select, Checkbox, Switch, FilterChip                     | Header, filters, Following, future Admin       |
| Navigation          | PageTabs, CategoryNavigation, Breadcrumbs, Pagination                                                | Category, Product, Advisory/search pages       |
| Status/metadata     | Badge, SeverityBadge, ExploitedBadge, SourceStatus, CoverageBadge, ConfidenceBadge, RelativeTime     | Lists and detail pages                         |
| Data display        | StatCard, StatGrid, Sparkline, DataTable, RecordList, AdvisoryRow, BulletinRow                       | Latest and detail pages                        |
| State patterns      | Skeleton, SkeletonRows, EmptyState, ErrorState, NotFoundState, PartialDataNotice, FreshnessNotice    | All routes                                     |
| Domain compositions | ProductCard, CategoryCard, AdvisorySummary, SourceCard, SourceCoverageTable, ReferenceList, Timeline | Relevant pages                                 |

## Recommended implementation order

1. Document the existing UI and agree the token/variant conventions.
2. Establish design tokens and a shared page/container/card/control foundation.
3. Standardise header, mobile navigation and footer.
4. Standardise PageHeader, Breadcrumbs, tabs, cards and page states.
5. Standardise badges, buttons, filters, rows, tables and statistics.
6. Refactor existing pages to use these components without changing their behaviour unnecessarily.
7. Implement page-specific UI changes only after shared foundations exist.
8. Add future features (Category types, product lifecycle, patches, Fix This First) into the documented page patterns.

## Important constraints

- Do not rewrite React, TanStack Router, Vite or the existing API architecture for this work.
- Do not add Storybook or another dependency unless its benefit justifies maintenance cost.
- Do not abstract every element into a component. Abstract stable, reused design decisions and domain compositions.
- Do not change global visual design by scattering new styles; use tokens and ADRs.
- Do not let a page-specific exception leak into the global component API unless other pages genuinely need it.
- Keep the interface restrained, product-first, accessible and useful.
