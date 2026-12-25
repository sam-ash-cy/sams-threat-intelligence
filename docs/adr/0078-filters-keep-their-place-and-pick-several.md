# Filters keep their place, pick several values, and show only choices with items

Status: Accepted. Refines ADR-0074's left filter panel; keeps ADR-0012's Bulletins and ADR-0039's Category tree.

## Context

The owner's review found that the filters did not behave as a reader expects:

- Choosing a filter, sort, tab or segmented option scrolled the page back to the top, on every page.
- Reset filters left the sort (and on News there was no Reset at all).
- Only one Source or one News publisher kind could be chosen at a time.
- A group Category (such as Network security) chosen in the Category filter listed no Advisories, because only the Products filed directly in it were matched, not those of its sub-Categories.
- A Category holding a single Product showed a page with one link on it.
- The pressed option of a segmented control was a faint shade, hard to tell apart; buttons showed the arrow cursor.
- News showed what looked like the same post twice.
- News's "Posted by" offered Vendors, Projects, Researchers and News sites while no such feed had posted, and the Category filter offered empty and feed-only Categories.

## Decision

- **Only a new page scrolls to the top.** The router resets scroll when the path changes; a change to the search alone (a filter, sort, tab or option) keeps the reader where they are. A caller that asks for a reset still gets it. While a changed list loads, the old rows stay (dimmed and marked busy), so the page keeps its height.
- **Reset clears everything but the search words.** On Advisory lists Reset filters clears every filter, the picked Product and the sort; the search keeps its own Clear. News gets a Reset filters button that clears every filter and the search.
- **Several values per group where the API takes them.** Severity (already), Source (checkboxes, up to `MAX_SOURCES_PER_FILTER` = 8, a comma list in `?source=`) and News's "Posted by" (checkboxes over the publisher kinds, a comma list in `?publisher=`). An Advisory or Bulletin shows when it matches any picked value in the group; groups still combine with AND. Category stays one choice: Advisory-filter Categories carry their own rules and the tree nests, so OR across them would be hard to read and slow.
- **A Category filter covers the Categories under it.** Choosing a Category matches the Products filed in it or in any active Category below it, at any depth, for Advisories, Bulletins and every list that uses the Category filter.
- **A Category with exactly one Product and nothing else** (no sub-Categories, feeds, links or filter rule) goes straight to that Product's page, replacing the history entry so Back does not bounce.
- **Show only choices that can show something.** The Category filter offers Categories with Products somewhere under them, and Advisory-filter Categories that are not only groups. `GET /api/bulletins/publishers` names the publisher kinds that have posted at least one Bulletin, and "Posted by" offers only those (plus any already in the URL, so it can be unticked); with none, the group is hidden.
- **Pressed and clickable look obvious.** The chosen segmented option is filled with the accent and bold, so it does not rely on a light shade; it meets AA. Every enabled button, summary, select, checkbox and radio (and their labels) shows the pointer cursor, set once in the base CSS.
- **Look-alike posts read apart.** The "duplicates" were different posts that a feed gives the same generic title (one Fortinet PSIRT or CISA ICS advisory each). When a post's link ends in an advisory ID (a short prefix, a two-digit year and a number, such as `ICSA-26-349-13` or `FG-IR-26-235`) and the title does not already say it, the ID is put in front of the title when Bulletins are built. Bulletins are rebuilt from their stored records on every feed Sync, even after a 304, so existing rows take the new titles at the next Sync and no migration is needed. The same item from two feeds was already shown once by its link key.

## Consequences

- A link that should start at the top while only its search changes must pass `resetScroll: true`.
- `?source=` and `?publisher=` accept comma lists; a single value still works, so old links keep working.
- The publisher list costs one small query per News visit; it is cached by the browser's query cache.
