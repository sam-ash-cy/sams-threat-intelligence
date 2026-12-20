# Advisory-filter Categories use a closed, typed filter, compiled by our own query builder

Status: Accepted. Refines ADR-0039 (the `advisory-filter` kind). The search field syntax of ADR-0048 compiles to the same filter.

## Context

Weakness topics (SQL Injection, XSS, SSRF), exploitation topics (Known Exploited, ransomware use) and severity bands are sets of Advisories, not groups of Products. They must be saved as data in the Catalog and run safely on every page view.

## Decision

- **A filter is JSON in a closed zod schema** (`packages/core/src/category/advisory-filter.ts`): a list of clauses that must all hold, each clause a field and a list of allowed values (any may match).

  | Field                 | Values                                     | Data it reads                               |
  | --------------------- | ------------------------------------------ | ------------------------------------------- |
  | `cwe`                 | CWE numbers                                | Advisory weaknesses (ADR-0044)              |
  | `capec`               | CAPEC numbers                              | through CWE (ADR-0044)                      |
  | `severity`            | `critical`, `high`, `medium`, `low`        | `advisories.severity`                       |
  | `exploited`           | `true`                                     | KEV, `exploited_at` (ADR-0007)              |
  | `ransomwareUse`       | `true`                                     | KEV's known-ransomware-use field (ADR-0044) |
  | `epssAtLeast`         | one number 0–1                             | EPSS (ADR-0044)                             |
  | `attackVector`        | `network`, `adjacent`, `local`, `physical` | stored CVSS vector (ADR-0044)               |
  | `exploitReference`    | `true`                                     | `has_exploit_reference` (ADR-0047)          |
  | `maliciousPackage`    | `true`                                     | an OSV `MAL-` Alias                         |
  | `ecosystem`           | OSV ecosystem names                        | package Identifiers in `affected`           |
  | `zeroDay`             | `true`                                     | the Admin's labels (ADR-0047)               |
  | `publishedWithinDays` | one number up to 3650                      | `published_at`                              |

- **Limits:** at most 8 clauses and 50 values; unknown fields or keys are refused at import.
- **One compiler** in `packages/db` turns a filter into a Drizzle query with bound values, newest first, paged with the existing cursors (ADR-0029). It is the only place filters become SQL.
- **Named rules for topics with no single field**, such as Remote Code Execution, are written as filters in `catalog/taxonomy.yaml` (ADR-0040), and the page shows the rule in words ("CWE-94, 77, 78 or 502, reachable over the network"). The page never claims more precision than the rule has.
- **Counts on the page are this filter's real count**, computed by the same query.

## Considered options

- **SQL or an expression language in the Category.** Rejected: an injection risk, and impossible to validate or index.
- **Keyword search for weakness topics.** Rejected where CWE exists: noisy and unexplainable. Keywords stay for search (ADR-0048).
- **Materialise each Category's Advisories at rebuild.** Faster reads, but every filter change needs a rebuild. Measure first; add only if live queries are too slow with indexes.

## Consequences

- Each field needs an index; the compiler test checks every field against a seeded database.
- A new field is a code change with a test, never Catalog data.

## Security

Values are bound parameters, never interpolated. The schema is closed and size-capped (ADR-0022). Every query is bounded by a page size.
