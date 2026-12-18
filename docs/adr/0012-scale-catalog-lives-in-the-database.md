# Scale phase: the Catalog lives in the database, YAML becomes an import format

Done last, after the testing phase works end to end with a handful of Products.

With thousands of Products, hand-editing YAML stops working, and the "add Product" screen needs somewhere to write. In the scale phase the database becomes the source of truth for the Catalog, and `catalog/*.yaml` becomes a format for bulk import and export. An import is safe to repeat: Products are keyed by their Identifiers, so importing a file again updates them instead of creating duplicates. Large lists can be generated from public sources such as Packagist package names, WordPress plugin slugs or NVD's CPE dictionary.
