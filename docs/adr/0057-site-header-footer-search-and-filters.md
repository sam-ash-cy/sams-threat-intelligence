# One header with a phone menu, one footer with real freshness, one search and filter model

Status: Accepted. Refines ADR-0016's navigation and states, ADR-0040's Categories menu and ADR-0048's search. Built on the components of ADR-0056.

## Context

`SiteHeader` is a sticky top bar (Latest, Categories, Following, About, search, theme) whose items wrap on phones; its own comment says there is no phone menu yet. `SiteFooter` shows the latest successful Sync and the NVD notice, and has no stale banner because the API does not give Sync intervals. `CategoriesMenu` lists a flat Category list. Filters live in `FilterSidebar`, which has no phone layout of its own.

## Decision

### Header

- **One `SiteHeader`** with fixed slots: brand (home), primary navigation, search, theme, and a slot for the Admin link once the Admin login exists (ADR-0051). Desktop and phone are two layouts of the same component.
- **On phones, a menu button opens a drawer:** focus moves into it and is kept there, Escape and the close button shut it, focus returns to the button, and the page behind does not scroll.
- **Active route** is marked with `aria-current="page"` and a visible indicator that is not colour alone.
- **The Categories menu reads the Category tree** (ADR-0039, ADR-0040): the 29 sections, each opening to level 2, with a filter box; never hundreds of links at once.

### Footer and freshness

- **One `SiteFooter`:** a short description, links to About and Sources, the notices that must be global (NVD's non-endorsement, ADR-0014) from our configuration, and one freshness line.
- **Freshness comes from the server.** `GET /api/sources` adds, per Source, its expected Sync interval from the runner's own configuration, and a summary `freshness`: `current`, `partial` (some Sources failing or overdue), `stale` (the newest Sync is more than twice its interval old, ADR-0016) or `unknown`. The browser never invents a threshold, and the newest success is never shown as proof that every Source is current.
- `partial` and `stale` show the quiet banner of ADR-0016 on every page, naming how many Sources are behind and linking to About.

### Search and filters

- **One `SearchPalette`** (⌘K and the header field), grouping results by type from `/api/search` (ADR-0048). A group appears only when its records and routes exist. Exact ID lookup stays first. A response to an older query is dropped, never shown as current.
- **One filter model:** filters that define a page's content live in the URL (ADR-0016) and are built from shared `FilterGroup`, `FilterChip` and reset controls. On phones they open in a bottom sheet with an "Apply" button; the active filters stay visible as chips above the list.

## Considered options

- **Separate phone and desktop headers.** Rejected: two copies drift.
- **A hard-coded stale threshold in the browser.** Rejected: it would be wrong for every Source with a different interval.
- **A left sidebar for the sections.** Rejected with ADR-0049.

## Consequences

The Sources route gains two fields; contract tests cover them. The drawer and bottom sheet get keyboard and focus tests.
