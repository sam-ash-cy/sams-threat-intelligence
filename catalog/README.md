# Catalog seed files

The Categories and Products to watch. There is one shared Catalog, curated by the Admin (ADR-0015).

- **Testing phase and public MVP:** these YAML files are the source of truth, and are loaded into the database when the server starts (ADR-0004). `starter.yaml` is the small set used for testing.
- **Scale phase, done last:** the database becomes the source of truth, and these files become a format for bulk import and export (ADR-0017). Importing a file again is safe, because Products are keyed by their Identifiers.

## Identifier kinds (ADR-0005)

- `package: { ecosystem, name }`: exact. OSV, GitHub Advisories, Packagist.
- `cpe`: exact. NVD, but only for the CVEs NVD has analysed.
- `wordpress-plugin` / `wordpress-theme`: exact. Wordfence, and the reference links in CVE records.
- `github-repo`: exact. Repository security advisories and releases.
- `cve-name: { vendor, product }`: name tier. Must equal the names in CVE records after normalising.
- `keywords`: last resort, shown only as possible matches.

`feeds` lists the RSS/Atom feeds owned by a Product; their posts become Bulletins (ADR-0012).
