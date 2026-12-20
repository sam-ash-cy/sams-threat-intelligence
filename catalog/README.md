# Catalog seed files

The Categories and Products to watch. There is one shared Catalog, curated by the Admin (ADR-0015).

- **Testing phase:** these YAML files are the source of truth, and are loaded into the database when the server starts (ADR-0004). `starter.yaml` is the small set used for testing.
- **Scale phase, before the public MVP (ADR-0031):** the database becomes the source of truth, and these files become a format for bulk import and export (ADR-0017). Importing a file again is safe, because Products are keyed by their Identifiers.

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
