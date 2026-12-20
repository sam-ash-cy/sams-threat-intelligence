# Categories form a shallow tree, and each has one of four kinds

Status: Accepted. Supersedes ADR-0004's "Categories are flat" and its rule that a Category's view is only its Products. Products stay the thing that is watched, and still sit in any number of Categories (ADR-0004). Builds on the Catalog in the database (ADR-0036).

## Context

Today a Category has a slug, a name and the Watch-all kinds (ADR-0027), and lists Products. Most of the 800-odd requested categories are not groups of Products: "SQL Injection" is a set of Advisories, "Ransomware News" is a stream of feed items, "NIST CSF" is a reference page (`docs/research/category-source-coverage.md`). They also need parents, ordering and per-page text.

## Decision

### Kinds

Each Category has a `kind`, which decides its main list:

| Kind              | Main list                                                        | Example                                   |
| ----------------- | ---------------------------------------------------------------- | ----------------------------------------- |
| `products`        | Its Products, with their Advisories and Bulletins, as today      | Web servers, PHP frameworks               |
| `advisory-filter` | Advisories that pass a saved, typed filter (ADR-0041)            | SQL Injection, Known Exploited            |
| `feed`            | Bulletins from the feeds it owns (ADR-0042)                      | Cybersecurity News, Government Advisories |
| `directory`       | Curated text, official links and related Categories and Products | NIST CSF, Vulnerability Scanners          |

Any kind may also own feeds (shown as a News section) and directory links, so "Cloud Security" can list cloud Products and cloud-security news. The kind only says what comes first and what its counts mean. The page always says how it is filled ("Advisories with CWE-89 from every Source", "3 feeds").

### Tree

- A Category can have **several parents**, so one concept is one record with one slug even when it is found in two places. Parent links carry a `position` for ordering among siblings.
- **Depth is at most 3** (section, group, leaf), and cycles are refused. Both are checked in `@sti/core` when the Catalog is imported or edited, before anything is written.
- **A section is marked, not inferred:** `categories.section` (boolean) marks the top-level sections of ADR-0040, and only sections appear in the Categories menu and on `/categories`. A section has no parent; once any section exists, every other active Category must have at least one parent, which the import checks. Before then (the starter Catalog, written before the taxonomy), Categories with no parent still import.

### Fields

Added to `categories`: `kind` (default `products`), `section`, `description`, `icon` (a name from an allow-list of the Lucide icons the site bundles), `seo_title`, `seo_description`, `active`, `featured`, `filter` (JSON, only for `advisory-filter`), and `links` (label and https URL pairs, for any kind). New tables `category_parents (child_id, parent_id, position)` and `category_related (category_id, related_id)`. All are written only by the Catalog import (ADR-0036) and later the Admin editor (ADR-0051); nothing in React hard-codes Categories.

### Active means it has something to show

A Category is `active`, and shown in navigation and the sitemap, only once it has content: a Product, a filter, a feed, or directory text with at least one link. The import refuses to mark an empty Category active. Inactive Categories stay in the data so the taxonomy can be seeded whole and switched on as it fills. As built: an active child also counts, so a section or group made only of Categories shows once one of them does; a file that leaves `active` out gets it from the content, and Products already in the database count; a load that empties a Category it does not name hides it. Export writes `active` only to keep a Category with content hidden.

## Considered options

- **Keep Categories flat and Product-only.** Rejected: the topics would need fake Products or hard-coded pages.
- **A separate page system per kind.** Rejected: four copies of navigation, SEO and Admin editing.
- **One `parent_id`.** Simpler, but the research found 17 concepts asked for under two groups; one parent would mean duplicate records.
- **Unlimited depth.** Rejected: deep trees are hard to browse on a phone, and three levels hold the requested taxonomy.

## Migration and compatibility

- One migration (the next free number, 0010 at the time of writing) adds the columns and tables. Existing Categories become `products` and active, with no parent and not sections, so their pages and API responses keep working. They are not shown as sections; the taxonomy file (ADR-0040) gives each one a parent. Until it lands, `/categories` lists Categories with no parent when no section exists yet.
- `GET /api/categories` adds `kind`, `section`, `parents` (each with this Category's `position` under it), `icon` and `featured`; existing fields keep their meaning. `GET /api/categories/:slug` adds the fields its kind needs. Contract tests cover both.
- Watch-all (ADR-0027) applies to `products` Categories only.
- The catalog file format gains the new keys; old files still import. `catalog:export` writes them.

## Security

The filter is data in a closed schema, never SQL (ADR-0041). Icons come from an allow-list, links must be https (ADR-0022), and description text is shown as escaped text with Markdown-style links only. Large Categories are paged with the existing cursors (ADR-0029).
