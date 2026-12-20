# Catalog seed files

The Categories and Products to watch. There is one shared Catalog, curated by the Admin (ADR-0015).

The database is the source of truth (ADR-0017, ADR-0036). These YAML files are the format for bulk import and export:

- `bun run catalog:load [file]` imports a file. Importing it again is safe: a Product is found by its slug, or else by its exact or name Identifiers, and updated instead of duplicated. A Product found by its Identifiers keeps the slug it has in the database.
- `bun run catalog:export [file]` writes the database's Catalog as one file.
- `starter.yaml` is the small set used for testing. The server seeds it only into an empty database (`--if-empty`), so a restart never overwrites the Catalog.

## Identifier kinds (ADR-0005)

- `package: { ecosystem, name }`: exact. OSV, GitHub Advisories, Packagist.
- `cpe`: exact. NVD, but only for the CVEs NVD has analysed.
- `wordpress-plugin` / `wordpress-theme`: exact. Wordfence, and the reference links in CVE records.
- `github-repo`: exact. Repository security advisories and releases.
- `cve-name: { vendor, product }`: name tier. Must equal the names in CVE records after normalising.
- `keywords`: last resort, shown only as possible matches.

`feeds` lists the RSS/Atom feeds owned by a Product; their posts become Bulletins (ADR-0012).

## Categories

Each Category has a `name`, and optionally a `slug` (made from the name if left out) and `watch-all`.

`watch-all` lists Identifier kinds the Category watches in full (ADR-0027). Only `wordpress-plugin` and `wordpress-theme` are allowed:

```yaml
categories:
  - name: WordPress plugins
    watch-all: [wordpress-plugin]
```

Since ADR-0037 it changes nothing that is synced: Wordfence keeps every record in its feed whatever the Catalog lists, and the matcher links each record to the Products that list it. The field is still accepted and stored, so existing Catalog files load.
