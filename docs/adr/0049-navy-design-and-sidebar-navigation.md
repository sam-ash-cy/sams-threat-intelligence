# A navy look, a section sidebar and a product-first home page

Status: Partly rejected by the owner on 2026-12-20. **The navy tokens and the sidebar are rejected:** the site keeps ADR-0016's grey palette, light and dark modes and its top bar, whose Categories menu lists the 29 sections (ADR-0040). **The order of the home page and the Product page (below) is accepted**, built in ADR-0016's look. The token table is kept as a record of what was considered.

## Context

ADR-0016 chose a grey palette and a top bar with a Categories menu, and rejected the dark "security operations centre" look as busy. The brief asks for a professional navy design (`#07111F` page, `#101D2D` panels, `#16263A` cards, `#268CFF` and `#36D5F2` accents) and navigation for 29 sections (ADR-0040). The contrast of every token was computed in `docs/research/brief-vs-current-plan.md`, "Design direction".

## Decision

### Tokens (dark)

| Token                     | Value     | Note                                           |
| ------------------------- | --------- | ---------------------------------------------- |
| Page                      | `#07111F` |                                                |
| Panel (sidebar, top bar)  | `#101D2D` |                                                |
| Card and row surface      | `#16263A` | 1 px borders, no shadows                       |
| Hairline                  | `#22344B` | decorative only                                |
| Primary text              | `#E6EDF5` | 12.97:1 on cards                               |
| Secondary text            | `#8FA3BF` | 5.94:1 on cards; nothing darker than `#7D8FA9` |
| Accent, links, focus ring | `#268CFF` | 4.57:1 on cards                                |
| Highlight                 | `#36D5F2` | active sidebar item, sparklines                |
| Button text on accent     | `#07111F` | white on blue fails (3.35:1)                   |

Light mode is kept and designed, not inverted (ADR-0016). Recommended: dark is the default, and the toggle remembers the Visitor's choice. Severity colours are re-checked on navy before use, and severity keeps its shape plus label, so colour is never the only signal. Glow is limited to the focus ring and the active sidebar item; no gradients on data.

### Navigation

- A collapsible **left sidebar** of the 29 sections from the Category tree, each with its icon, expanding to level 2. On phones it is a drawer. It is built from `GET /api/categories`, never hard-coded.
- A **top bar** with full-width search (ADR-0048), Following and the theme toggle.
- Section pages list their children and level 3.

### Home page

In order: search; four stat tiles with real weekly counts (ADR-0030); "Fix this first" for the Following list, or across the Catalog when it is empty (ADR-0047); the Breaking strip of official items (ADR-0042); latest Advisories and Bulletins; featured Categories. Tiles for threat actors or malware appear only once that data exists (ADR-0052). No world maps, radar charts or decorative widgets.

### Product page first

Identity and support status, then Fix this first, fixes, releases and lifecycle (ADR-0045), Advisories, Bulletins, and Coverage (ADR-0034), with technical detail in labelled sections below.

## Considered options

- **Keep ADR-0016's grey.** Calm, but not the owner's brief.
- **Dark only.** Rejected: many people read long text better in light mode.
- **A SOC dashboard with many live panels.** Rejected: it hides the core tasks and invites unsupported numbers.
- **Restyle at the very end.** Rejected: pages built before then would be styled twice.

## Consequences

Only CSS variables and the shell change; the components of ADR-0016 keep their structure. The Docker site check (`bun run site:up`) and the accessibility tests run against both modes.

## Licensing

The inspiration screenshot belongs to a third party: only general patterns are used, never its name, logo or exact layout.
