# Every start loads new catalog entries

Status: Accepted. Supersedes ADR-0036's "the starter Catalog is seeded once"; the rest of ADR-0036 stays.

## Context

The Docker site and `bun run dev` ran `catalog:load-all --if-empty`, which loads catalog/ only into an empty database. A database seeded from an older catalog/ therefore never got the entries added since: a local site showed 5 Products while catalog/ holds about 2,000.

## Decision

- **Start-up runs `catalog:load-all --new-only`.** It loads, from every file in catalog/, only the Categories, Vendors and Products the database does not hold yet. An empty database gets every file, as before.
- **Deleted stays deleted.** A Product or Category the Admin deleted (a `catalog.delete` audit row) is never loaded again at start-up.
- **A new Product whose exact or name Identifier belongs to a Product in the database is left out**, because taking the Identifier would change the held Product. The command names these Products as a warning; `catalog:load-all` loads them.
- **Rows the database already holds are never changed at start-up**, so the Admin's edits survive a restart. Changes to existing entries in catalog/ are loaded on purpose with `bun run catalog:load-all`, which works as before.
- **One exception, only while the database has no section yet: a held Category with no parent takes the file's parents**, keeping every other field as the database has it. Without it a database seeded before the taxonomy (ADR-0040) could never load it: its starter Categories would be active with no section. Once sections exist, a Category the Admin took out of the tree stays out.
- **A conflict does not stop the site.** `--new-only` loads each file in its own transaction. A file whose new entries conflict (for example a Category name already held under another slug) is skipped with a warning, the other files still load, and the command exits 0. Without `--new-only` a conflict still fails the command, and all files load or none.
- `--if-empty` is gone.

## Considered options

- **Run `catalog:load-all` on every start.** New and changed entries would both arrive, but every restart would undo the Admin's edits to entries in catalog/: the option ADR-0036 rejected.
- **Remember a hash per catalog file and reload changed files.** Changed entries would arrive too, but it needs a new table, and an Admin edit to an entry in a changed file would still be undone.

## Consequences

- A Product added to an existing Category arrives, but the existing Category is not recomputed: one hidden because it was empty stays hidden until `catalog:load-all` or the Admin shows it.
