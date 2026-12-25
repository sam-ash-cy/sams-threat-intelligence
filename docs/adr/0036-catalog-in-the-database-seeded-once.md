# The database holds the Catalog: YAML is seeded once, imported and exported

Status: Accepted. Partly superseded by ADR-0073: every start now loads the entries the database lacks. Refines ADR-0017 (how the Catalog moves into the database) and replaces ADR-0004's "loaded into the database when the server starts". ADR-0035's re-matching after an Identifier change stays.

## Decision

- **The database is the Catalog's source of truth.** Every reader (the API, the matcher, the Sync runner, Coverage) already reads Categories, Products, Identifiers and feeds from it; nothing reads YAML at run time.
- **The starter Catalog is seeded once.** The Docker site and `bun run dev` run `catalog:load --if-empty`, which loads `catalog/starter.yaml` only when the database holds no Category and no Product. A restart or a rebuilt image never overwrites the Catalog.
- **Import is `bun run catalog:load <file>`**, a command for the Admin, not an HTTP route: there is no Admin login yet (ADR-0015). It keeps the strict validation and 5 MiB limit of ADR-0022.
- **A Product is found by its slug, or else by its Identifiers.** A file entry whose slug is not in the database, and whose exact or name Identifiers belong to one Product the file does not name, updates that Product instead of creating a duplicate. The Product keeps its slug, so links and Following (kept in the browser as slugs, ADR-0032) keep working; its name and the rest come from the file. Identifiers belonging to two Products, or two entries finding one Product, are refused and nothing changes. A Product with only keywords is found by slug only: keywords may be shared.
- **Export is `bun run catalog:export [file]`**: the whole database Catalog as one catalog file, which imports back unchanged.
- No schema change: the tables of ADR-0004 already hold everything.

## Considered options

- **Update the slug to the file's when found by Identifiers.** The file would win, but every link and Following entry for that Product would silently break.
- **Keep loading the YAML on every start.** Simple, but any change made in the database (by `catalog:load` of another file today, by the Admin's editor later) would be undone by a restart.

## Consequences

- To change the Catalog of a running site, import a file with `catalog:load`; editing `starter.yaml` changes only new databases. `bun run db:reset` starts again from it.
- An export larger than the import limit is written with a warning and must be split before it is imported again.
