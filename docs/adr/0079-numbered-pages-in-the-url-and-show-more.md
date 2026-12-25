# Numbered pages in the URL, and Read more on long text

Status: Accepted. Supersedes ADR-0074's rejection of numbered pages and its "Show more" pager; the rest of ADR-0074 stands.

## Context

The owner's review found that Fix this first, News, Following, the directories and other tables grew by "Show more" or not at all, that the Versions table on a big Advisory runs to thousands of rows, and that long descriptions, Affects lists and references push the rest of a page far down. ADR-0074 rejected numbered pages because the list API paged only by cursor.

## Decision

- **Every long table or list is paged, about 25 rows a page.** Under it, "Showing 26–50 of 2,000" and a `Pagination` row: Previous, page numbers with gaps, Next. The page links are real links, so a page can be bookmarked and shared.
- **The page number is in the URL**: `page`, or a list's own field (`newsPage`, `fixesPage`, `versionsPage`, `possiblePage` and the Admin lists' fields) when one page shows several lists. Changing any other search field, such as a filter, sends every list back to page 1.
- **The API pages by offset where it lists from the database.** `/api/advisories`, `/api/bulletins`, `/api/products/:slug/fixes` and `/api/fix-first` take `offset` next to `limit`, and their answers carry `total` (Fix this first also `tierCounts` and `possibleTotal`). The cursor stays for clients that already use it. Lists the page already holds whole (the directories, Following, threat profiles, ecosystems, Versions, the Admin tables) are paged in the browser with the same component.
- **Short previews keep their "full list" link** (the home page, a Product's Fix this first) and are not paged.
- **Long text and short lists use one shared toggle.** `ShowMoreText` cuts text to a few lines with Read more; `ShowMoreList` shows the first items with "Show all N". Both are real buttons with `aria-expanded` and `aria-controls`, and the whole text stays in the page.
- **Fix this first's CSV** exports the top 100 ranked rows, fetched when the button is pressed, not only the page on screen.

## Considered options

- **Keep the cursor and "Show more".** Rejected: the owner asked for pages, and a cursor cannot jump to page 7 or link to it.
- **Infinite scroll.** Rejected: the footer becomes unreachable and a position cannot be shared.
- **Page every list on the server.** Rejected for lists the page already loads whole: a second request per page adds nothing.

## Consequences

Deep pages cost an `OFFSET` scan; at the site's size this is fine, and the cursor remains for anything that must walk the whole list. `pager.tsx` is replaced by `pagination.tsx`, and the threat profile page's own fold by `show-more.tsx`.
