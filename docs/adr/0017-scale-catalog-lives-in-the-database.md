# Scale phase: the Catalog lives in the database, YAML becomes an import format

Status: Accepted. Its place in the build order is superseded by ADR-0031: built before the public MVP, which comes last. Refined by ADR-0036: how it is seeded, imported and exported.

With thousands of Products, hand-editing YAML stops working, and the Admin's Catalog editor and approved Suggestions (ADR-0015) need somewhere to write. In the scale phase the database becomes the source of truth for the Catalog, and `catalog/*.yaml` becomes a format for bulk import and export.

An import is safe to repeat: Products are keyed by their Identifiers, so importing a file again updates them instead of creating duplicates. Large lists can be generated from public sources such as Packagist package names, WordPress plugin slugs, NVD's CPE dictionary, or the vendor and product names in the CVE List.

## Security

Bulk imports are Admin-only and pass the same strict catalog validation and size limits as the YAML files (ADR-0022).
