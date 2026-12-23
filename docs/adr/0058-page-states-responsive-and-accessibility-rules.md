# Every page shares one set of states and one set of responsive and accessibility rules

Status: Accepted. Refines ADR-0016's "States" and "Accessibility" sections, which stay: WCAG 2.2 AA in both themes.

## Context

`SkeletonRows`, `EmptyState` and `ErrorState` exist and are reused by lists, but several sections return nothing when their request fails (the stat tiles disappear), there is no rate-limited, partial or stale state, the newest-Bulletins column vanishes below extra-large widths, and the Coverage table has no phone layout.

## Decision

### States

| State            | When                             | Shows                                                   |
| ---------------- | -------------------------------- | ------------------------------------------------------- |
| Loading          | first request                    | skeletons at the real size, so nothing jumps            |
| Empty            | the query succeeded with nothing | why, and what is watching (ADR-0016)                    |
| Error            | the request failed               | a plain message and a retry button, no internal details |
| Rate-limited     | HTTP 429 (ADR-0029)              | when to try again, from `Retry-After`                   |
| Not found        | an unknown slug or ID            | links to search and Categories                          |
| Partial          | some of a page's requests failed | what loaded, with a notice naming what is missing       |
| Stale or partial | freshness says so (ADR-0057)     | the quiet banner                                        |
| Unknown          | freshness is `unknown`           | the footer line only, no banner                         |

- **A failed request is never shown as empty, zero or nothing.** A section whose data failed keeps its heading and shows its error.
- All states are components in `page-states.tsx` (ADR-0056), used on every page.

### Responsive

- Phone, tablet and desktop are designed layouts, from the breakpoints in the tokens (ADR-0056), not wrapping by accident.
- **Nothing useful disappears at a breakpoint** without another way to reach it: the newest Bulletins become a tab on phones.
- Wide tables use one of two documented patterns: horizontal scroll with a sticky first column, or rows stacked as label and value. Each table says which.
- Long navigation and filter lists use disclosure: the drawer and bottom sheet of ADR-0057.

### Accessibility

- Semantic HTML first; ARIA only where HTML has no element.
- Every control has a visible focus ring, an accessible name and a target of at least 24 by 24 px.
- Motion respects `prefers-reduced-motion`; charts have text alternatives (ADR-0056).
- **Each page and shared component lists its own checks:** keyboard path, screen-reader names, both themes and a phone width. Page tests assert the names and keyboard path.

## Considered options

- **Leave states to each page.** Rejected: that is how the silent `null`s happened.
- **Hide secondary columns on phones.** Rejected: users lose content with no way back.

## Consequences

Each page PR of ADR-0059 includes its states and its responsive and accessibility checks.
