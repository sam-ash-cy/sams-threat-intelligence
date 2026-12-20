# One shared UI layer: tokens, primitives and domain components, each defined once

Status: Accepted. Refines ADR-0016's building blocks and visual system. ADR-0016's grey palette stays (ADR-0049's navy look was rejected); this ADR is about where the design lives, not how it looks. The code-level review behind it is `docs/research/ui-architecture-review.md`.

## Context

`apps/web/src/ui/` already holds the shell, search, Category menu, stat tiles, Advisory and Bulletin rows, filters, tabs, badges, Source status, links, times, Follow and page states. But pages still write their own cards, buttons, breadcrumbs, headings and tables (the Advisory page has a local `card` class, the Coverage tab an inline table), and recurring values such as `rounded-[6px]` and `min-h-8` are repeated as Tailwind strings. A global change today means editing many files.

## Decision

### Tokens

- **One semantic token layer in `apps/web/src/styles.css`,** exposed to Tailwind through its theme: colour roles (page, surface levels, border, text levels, accent, severity, status), type scale, spacing, radii, border widths, content widths, breakpoints, focus ring, layering and motion.
- **Light and dark themes both stay** (ADR-0016). Every text, control, focus and severity pairing is contrast-checked in both, in a test over the token values.
- **Pages and components use tokens, never one-off values,** for anything that recurs. An arbitrary value needs a one-line comment saying why.

### Components, in four families

| Family       | Components                                                                                                                                                                | Owns                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Primitives   | `Card` (default, compact, interactive, subtle), `Button`, `IconButton`, `TextInput`, `SearchInput`, `Select`, `Checkbox`, `Switch`, `Badge`, `Chip`                       | the visual contract and states: focus, disabled, pressed, loading, invalid |
| Layout       | `PageContainer`, `PageHeader`, `PageSection`, `SectionHeading`, `Breadcrumbs`                                                                                             | widths, spacing and heading order                                          |
| Data display | `RecordList`, `DataTable`, `Pagination`, `StatCard`, `StatGrid`, `Sparkline`, `MetadataList`, `Timeline`                                                                  | alignment, narrow-screen behaviour, paging                                 |
| Domain       | `SeverityBadge`, `ExploitedBadge`, `SourceStatus`, `CoverageBadge`, `ConfidenceBadge`, `AdvisoryRow`, `BulletinRow`, `ProductCard`, `CategoryCard`, `SourceCoverageTable` | domain meaning, composed from the families above                           |

- **Domain components keep their meaning.** `SeverityBadge` and `ExploitedBadge` use `Badge`'s layout but keep their own logic; a generic Badge never replaces them. Colour is never the only cue (ADR-0016).
- **Links stay links and actions stay buttons.** `Button` can render a link only through an explicit `href` variant that outputs an `<a>`; Advisory rows link inside the site, Bulletin rows outside, through `ExternalLink` (ADR-0022).
- **Pages own data and composition,** not styling: no page defines its own header, footer, card, button, badge, tab, table or state markup.
- **Existing names and files are kept** where they fit (`stat-tiles.tsx` becomes `StatGrid` of `StatCard`s only if its consumers move in the same PR). Files keep the "named for what they do" rule (CLAUDE.md).
- **Each shared component** has a small typed API, its variants, a test of its states and accessible name, and one entry in `docs/ui/component-catalog.md`: what it is for, its variants and where it is used.

### Statistics

`StatCard` shows a label, the real value, the change against the previous period and a `Sparkline` with a text alternative. A failed stats request shows an "unavailable" card in the same space, never zeroes and never nothing (ADR-0030). A new metric needs a written definition and window first.

## Considered options

- **Rebuild the UI from scratch or adopt a component library.** Rejected: the existing layer works, and a library would bring its own look and a dependency to keep current.
- **Storybook.** Not now: the catalog file and component tests cover it without another tool to maintain.
- **One configurable `Card` with free styling props.** Rejected: it lets every page invent its own card again.
- **Componentise every element.** Rejected: only stable, repeated decisions become components.

## Consequences

- The move is incremental: tokens and primitives first, then one PR per family of pages, with page tests unchanged in behaviour.
- `bun run site:up` and the page checks of CI keep passing at every step.
