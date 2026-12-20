# Products gain releases and support lifecycle; fixes come from Advisory data, not guesses

Status: Accepted. Extends ADR-0011 without changing its boundary: the site knows published releases, never which version a Visitor runs. Keeps Bulletins (ADR-0012) and typed references (ADR-0033).

## Context

A Product page should say the latest version, which branches are supported and until when, recent releases, and the fixed version for each Advisory. Today a Product has a slug and a name. Fixed versions are already in the stored ranges (OSV `fixed` events, CVE `lessThan`), and Patch links are typed (ADR-0033). endoflife.date publishes release cycles, latest versions and end-of-life dates for a few hundred technologies.

## Decision

### Four separate things

- **Bulletin:** an announcement a vendor or project published (ADR-0012).
- **Release:** a published version with its date and link.
- **Lifecycle:** a release cycle (branch) and its support dates.
- **Fix:** the version or vendor instruction that resolves an Advisory.

A php.net post about 8.3.4 is a Bulletin; 8.3.4 is a Release; the CVEs it fixes are Advisories whose ranges say "fixed in 8.3.4". They link; none is copied into another.

### Lifecycle and releases from endoflife.date first

- A new Identifier kind, **`endoflife-date`**, holds a Product's name on endoflife.date (`php`, `nodejs`). It is a precise name in an outside system (CONTEXT.md, "Identifier"), and the existing import and Coverage rules apply.
- A new Source reads endoflife.date's API once a day for each Product with that Identifier (a few hundred requests at most, under the runner's throttle), or a bulk endpoint if the API offers one at build time.
- `product_lifecycles (product_id, cycle, released_on, latest_version, latest_on, support_until, eol, lts, source_id, observed_at)`: `support_until` and `eol` stay separate, as the Source keeps them, and each may be a date, "yes" or "no".
- `product_releases (product_id, version, released_on, url, source_id)` is filled only by Sources that state versions and dates. GitHub Releases (by `github-repo` Identifier) and package registries come later, each in its own Source ADR. A Bulletin never becomes a Release by parsing its title.

### Fixes from what Sources say

- "Fixed in" comes from the Advisory's stored ranges, labelled with the Source that said it, and from Patch references (ADR-0033) and vendor remediations (ADR-0046). It is computed when the page is read, so no fix table is needed yet.
- The latest Release is never shown as the fix unless a Source says so.
- Ranges are still not evaluated against versions (ADR-0011). Whether a given version is affected needs its own ADR with per-ecosystem rules (roadmap, later).

## Considered options

- **Bulletins only.** Rejected: support dates and latest versions need structured queries.
- **A remediation table now.** Deferred: ranges, Patch links and CSAF remediations cover it, read at page time like references (ADR-0033).
- **Infer fixed versions from the latest release.** Rejected: often wrong.
- **An installed-version inventory.** Rejected again (ADR-0011).

## Migration and compatibility

One migration adds the two tables and the Identifier kind. `GET /api/products/:slug` adds `lifecycle` and `releases`; Coverage lists the new Source for Products with the Identifier.

## Licensing and security

endoflife.date's licence is confirmed when the Source is built and recorded in its `terms` (ADR-0043). Its descriptions drawn from Wikipedia are CC BY-SA, so only dates, versions and links are stored. Version strings are untrusted text, escaped on output, never evaluated (ADR-0022).
