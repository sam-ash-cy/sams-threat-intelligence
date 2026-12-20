# Each Product's Coverage comes from our own Source definitions

Status: Accepted. Refines ADR-0005, ADR-0016 and ADR-0029.

ADR-0016 gives every Product page a Coverage tab: each Source with its status, when it last synced, and which Identifier it matches on, with a banner when the Product is not covered. Until now the tab listed every Source's health, whether or not it could ever report on that Product.

## Decision

- **Each Source says which Identifier kinds it can match on** (`Source.matchesOn`, ADR-0005), written in its adapter beside its attribution, never read from Source data:

  | Source               | Matches on                                                                                               |
  | -------------------- | -------------------------------------------------------------------------------------------------------- |
  | NVD                  | `cpe`, `keyword`                                                                                         |
  | GitHub Advisories    | `package`, `github-repo`, `keyword`                                                                      |
  | CVE List             | `cve-name`, `cpe`, `package`, and `wordpress-plugin` / `wordpress-theme` from reference links, `keyword` |
  | OSV                  | `package`                                                                                                |
  | Wordfence            | `wordpress-plugin`, `wordpress-theme`                                                                    |
  | CISA KEV             | none: it only marks Advisories Exploited                                                                 |
  | A feed (one per URL) | none by Identifier: it covers the Product that lists it, with Bulletins                                  |

  `keyword` is listed only for the Sources that store every vulnerability (NVD, GitHub, the CVE List), since a keyword can only find text in what is stored. As in matching, a keyword counts only for a Product with no other Identifier, and gives possible Matches only.
- **`sourcesCoveringProduct`** in `@sti/core` picks the Sources whose kinds meet the Product's Identifiers, plus the feed Sources of its own feeds.
- **A feed has one owner by its Source ID, not its exact text:** the Catalog check refuses two spellings of one feed URL (`PHP.net` and `php.net`) on two Products, as it already refused the same text (ADR-0012). Both would be one feed Source, whose Bulletins go to one Product only, so the other Product's Coverage would list a feed that never serves it.
- **`GET /api/products/:slug` returns `coverage`:** for each covering Source its ID, name, the Identifier labels (or feed URL) it matches on, and its health from the Sync state: status, last attempt, last success and our own last-error summary. The route builds only the registered Sources and this Product's own feed Sources, never every feed in the Catalog. The Product page reads it in one request instead of `/api/sources`.
- **The Coverage tab** lists only those Sources. A failing Source shows "Failing" with its error and when it last synced. A banner says the Product is not covered, and why: no Source can match its Identifiers, or none of its Sources is working.

## Considered options

- **Coverage from Source data** (which Sources have records that matched the Product). It shows what was found, not what could be found, so a new Product would look uncovered until something is published.
- **A fixed table of kinds to Sources in one file.** Shorter, but a new adapter could be added without saying what it covers. On the Source, it sits next to the code that decides it.
- **"Failing since 14:02"** (ADR-0016) needs the time the Source started failing, which the Sync state does not keep. The tab shows the last success time instead; storing the first failure is a later schema change.

## Consequences

- Kinds are coarse: OSV shows for a package in an ecosystem OSV does not know, and Wordfence's WordPress core CPE is left out. A Source with a narrower rule would need more than a list of kinds.
- Adding a Source means filling in `matchesOn`, or its Products will not list it.

## Security

The names and kinds come from our own code (ADR-0014). The error text is the runner's own summary, never upstream text (ADR-0022). The slug is checked with zod as before.
