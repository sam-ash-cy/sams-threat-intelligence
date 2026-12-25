# Every start loads new catalog entries

Status: Accepted. Supersedes ADR-0036's "the starter Catalog is seeded once"; the rest of ADR-0036 stays.

## Context

The Docker site and `bun run dev` ran `catalog:load-all --if-empty`, which loads catalog/ only into an empty database. A database seeded from an older catalog/ therefore never got the entries added since: a local site showed 5 Products while catalog/ holds about 2,000.

## Decision

- **Start-up runs `catalog:load-all --new-only`.** It loads, from every file in catalog/, only the Categories, Vendors and Products the database does not hold yet. A Product is held when its slug is in the database, or when one of its exact or name Identifiers belongs to a Product there. An empty database gets every file, as before.
- **Rows the database already holds are never changed at start-up**, so the Admin's edits survive a restart. Changes to existing entries in catalog/ are loaded on purpose with `bun run catalog:load-all`, which works as before.
- **One exception: a held Category with no parent takes the file's parents**, keeping every other field as the database has it. Without it a database seeded before the taxonomy (ADR-0040) could never load it: its starter Categories would be active with no section.
- **A conflict does not stop the site.** When the new entries cannot be loaded (for example a Category name already held under another slug), `--new-only` prints why, loads nothing and exits 0, and the server starts on the Catalog it has. Without `--new-only` a conflict still fails the command.
- `--if-empty` is gone.

## Considered options

- **Run `catalog:load-all` on every start.** New and changed entries would both arrive, but every restart would undo the Admin's edits to entries in catalog/: the option ADR-0036 rejected.
- **Remember a hash per catalog file and reload changed files.** Changed entries would arrive too, but it needs a new table, and an Admin edit to an entry in a changed file would still be undone.

## Consequences

- A Product added to an existing Category arrives, but the existing Category is not recomputed: one hidden because it was empty stays hidden until `catalog:load-all` or the Admin shows it.
