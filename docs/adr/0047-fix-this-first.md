# "Fix this first": ranked tiers with the reasons shown, no hidden score

Status: Accepted; the owner chose the zero-day rule on 2026-12-20. Uses ADR-0044's enrichment, ADR-0033's references, ADR-0045's fixes and ADR-0005's Match tiers.

## Context

The positioning research found that a KEV and EPSS ranking is common, but one per followed Product, with the reasons shown and for free, is not (`docs/research/competitors-and-positioning.md`). The signals mean different things and are often missing.

## Decision

### Tiers, then order within a tier

| Tier | Label                  | Rule                                                              |
| ---- | ---------------------- | ----------------------------------------------------------------- |
| 1    | Exploited              | In the latest CISA KEV catalog (`exploited_at`, ADR-0007)         |
| 2    | Exploitation reported  | CISA SSVC `exploitation: active`, not in KEV (ADR-0044)           |
| 3    | Likely to be exploited | EPSS at or above 0.1, or SSVC `poc`, or a typed Exploit reference |
| 4    | Severe                 | CVSS 9.0 or more, or 7.0 or more with a network attack vector     |
| 5    | Other                  | Everything else                                                   |

Within a tier: EPSS (highest first, missing last), then CVSS, then newest. The 0.1 threshold is a starting value; changing any rule bumps the method version.

### Scope

- Computed per Product, per Category (`products` and `advisory-filter` kinds) and over the Visitor's Following list (sent as slugs, ADR-0032), by one server query from stored data. Nothing is persisted, so there is no stale score.
- Only **exact and name** Matches rank. **Possible** Matches (keyword) appear in a separate "possibly affects" list (ADR-0005).
- Each row lists its reasons: "Exploited (KEV, 2026-11-03) · EPSS 0.94 (2026-12-19) · Critical 9.8 · Fixed in 8.3.4 (OSV)". A missing signal says "no EPSS score", never zero.
- The API returns `method: "fix-first-1"` and the reasons with every list, so the ranking can be checked.
- A fix's presence is a reason shown, not a tier input: the list says what matters, and whether a fix exists.

### Stored to make it fast

- `advisories.has_exploit_reference` is set at rebuild from the merged references (ADR-0033), which are otherwise read at page time.

### Words kept apart

Severity is not likelihood; EPSS is not exploitation; an Exploit link is not exploitation in the wild; KEV is not every exploited flaw; the latest release is not the fix. The page's "How this is ranked" note says so.

### Zero-day

No Source has a zero-day field. "Zero-day" is a label the Admin sets on an Advisory, stored by its display ID (the CVE where there is one), not its row ID, so it survives rebuilds that recreate the row (ADR-0026), only with a link to a vendor or CISA statement that it was exploited before a fix existed, and shown as "Exploited before a fix (vendor, date)". Nothing sets it automatically, and AI never suggests it as fact (ADR-0053). Having no zero-day label at all was rejected: the Zero-Day section would hold only news.

## Considered options

- **Sort by CVSS.** Rejected: severity is not likelihood or exploitation.
- **Sort by EPSS.** Rejected: ignores known exploitation and impact.
- **A weighted composite score.** Deferred: weights are hard to justify and hide reasons. A later ADR may add one, with its formula, tests and limits.
- **An AI risk score.** Rejected (ADR-0053).

## Consequences

- Deterministic tests fix the tier and order for each combination of signals, including missing ones.
- The home page and every Product and Category page can show the same list with the same reasons.

## Security

The Following list is validated as slugs and capped (ADR-0032). Nothing here infers affected versions, fixes or exploitation.
