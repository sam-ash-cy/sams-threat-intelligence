# Each Source records its terms: what may be stored, shown and reused

Status: Accepted. Refines ADR-0014. The owner chose the commercial-use rule on 2026-12-20.

## Context

ADR-0014 shows where data came from and lists known obligations in prose. New Sources differ widely: CC0 (KEV), CC BY 4.0 (GitHub), share-alike (Ubuntu's OSV data, endoflife.date descriptions), non-commercial (Chainguard's OSV data, Malpedia, AlienVault OTX), "attribution requested" (EPSS), and news outlets that forbid storage (`docs/research/category-source-coverage.md`). A feed that answers is not permission to republish it.

## Decision

### Terms live beside the code, like Coverage

Each Source adapter declares `terms`, next to its attribution and `matchesOn` (ADR-0034); a feed's terms are part of its Catalog entry, for Product feeds and Category feeds alike (`product_feeds` and `category_feeds`, ADR-0042); until they are written, a feed gets the conservative default (`needs-review`, link only). A test fails if any registered Source lacks them.

| Field                              | Values                                                            |
| ---------------------------------- | ----------------------------------------------------------------- |
| `publisher`, `homeUrl`, `termsUrl` | text, https URLs                                                  |
| `licence`                          | an SPDX ID (`CC0-1.0`, `CC-BY-4.0`) or `custom`                   |
| `attribution`, `notices`           | our own text, shown on the About page and where the data is shown |
| `store`                            | `full` or `metadata-only`                                         |
| `display`                          | `full`, `excerpt` or `link-only`                                  |
| `redistribute`                     | `allowed`, `share-alike`, `not-allowed` or `unknown`              |
| `commercial`                       | `allowed`, `non-commercial`, `permission-required` or `unknown`   |
| `logos`                            | `allowed` or `not-allowed`                                        |
| `reviewedAt`, `review`             | a date; `reviewed` or `needs-review`                              |
| `caveats`                          | short text shown on the Source's About entry                      |

### Unknown is not permission

A Source whose terms are `unknown` or `needs-review` gets the conservative handling: metadata and link only, no excerpt, no export. The Admin's Sources page (ADR-0051) lists every Source needing review.

### Aggregators keep the upstream's terms

OSV's licence differs per upstream. A table in code maps an OSV ID prefix to its upstream and licence (GHSA, DSA and DLA, USN, RHSA, SUSE, CGA and so on). The Advisory page credits the upstream, and records from an upstream whose `commercial` value the site cannot meet are not stored.

### Commercial use

**The site is treated as possibly commercial** (it may one day carry ads or a paid tier), so `non-commercial` and `permission-required` Sources (Chainguard's OSV records, Malpedia, OTX, ransomware.live, parts of abuse.ch) are left out unless their owners agree in writing. Declaring the site non-commercial for good was rejected: it would rule out ads or a paid tier later.

### The About page is generated

`/about` lists every Source from its `terms`, so adding a Source updates it in the same change (ADR-0014).

## Considered options

- **An attribution URL only.** Rejected: attribution and permission are different questions.
- **One `compliant` flag.** Rejected: it hides which uses are allowed.
- **Terms in the database.** Not needed for code-defined Sources; feeds already live in the Catalog, which is in the database.
- **Treat robots.txt as a licence.** Rejected: crawl guidance is not a right to republish.

## Consequences

- Every existing Source gets its `terms` in one PR, with ADR-0014's obligations moved into them.
- The launch checklist (ADR-0031, ADR-0055) fails while any enabled Source is `needs-review`.
- A terms change upstream means a code or Catalog change and a new `reviewedAt`.

## Security

Attribution text never comes from Source data (ADR-0014). No authentication, CAPTCHA, paywall or other access control is bypassed. No proprietary binaries or patch installers are mirrored; patches are links.
