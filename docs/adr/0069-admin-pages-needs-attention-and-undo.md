# Admin pages, Needs attention first, and confirm or undo on every action

Status: Accepted; its six pages are changed into nine by ADR-0075. Changes ADR-0051's single `/admin` page into six pages. Keeps ADR-0015's sign-in and ADR-0022's CSRF, cookie, lockout, body limits and audit unchanged.

## Context

The Admin runs the site alone. On one long `/admin` page, "what needs me today?" meant scrolling past every queue and every Source; a failing Source was somewhere among 40 rows; a possible Match did not say why it matched; some actions were one click with no way back and no message.

## Decision

- **Six pages under one header and tab row:** Needs attention (`/admin`), Review (`/admin/review`: possible Matches, your decisions, threat profile mentions, merge conflicts), Data sources (`/admin/sources`: health, Sync now, terms, skips), Catalog (`/admin/catalog`: Suggestions, then the editor), Labels (`/admin/labels`: zero-day labels, assessed relations) and Audit log (`/admin/audit`, filter in `?q=`). Each has its own tab title from `ADMIN_PAGE_TITLES` in `page-titles.ts`; every `/admin` path stays noindex. They are flat routes, each wrapped in the same layout: a nested `/admin` layout route broke TanStack Router's types for every other page.
- **Needs attention first:** a count and a link straight to the queue for failing Sources, possible Matches, Suggestions, merge conflicts, threat profile mentions and Source terms to review. Counts come from the same list endpoints the queues read, so they never disagree; no new endpoint.
- **Each possible Match says why:** the API returns `matchedKeyword`, the keyword Identifier that made it possible (ADR-0005), and the row links to the Advisory and the Product.
- **Confirm or undo on every action, with a message:** where the API can reverse it (match decision, zero-day label, assessed relation, catalog save) the success message has Undo; elsewhere (threat mention decision, Suggestion reject, label and relation remove, catalog delete) the browser asks first. Sync now asks nothing: it is safe to repeat.
- **Keys on the possible Matches only:** j and k move (the site's row keys), c confirms, x rejects, focus moves to the next row.

## Considered options

- **A new summary endpoint for the counts.** Rejected: one more route to secure and keep in step, for six numbers the lists already give.
- **A custom dialog for confirms.** Rejected for now: `window.confirm` is the house pattern, keyboard-accessible and one line.

## Consequences

`apps/web/e2e/admin-tasks.e2e.ts` walks the Admin's six tasks against a stateful fake admin API and runs axe on every Admin page in both themes.
