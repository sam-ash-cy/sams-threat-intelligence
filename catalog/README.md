# Catalog seed files

The Categories and Products to watch.

- **Testing phase:** these YAML files are the source of truth and are loaded into the database when the server starts (ADR-0004). `starter.yaml` is the small set used for testing.
- **Scale phase, done last:** the database becomes the source of truth, and these files become a format for bulk import and export (ADR-0012). Importing a file again is safe, because Products are keyed by their Identifiers.
