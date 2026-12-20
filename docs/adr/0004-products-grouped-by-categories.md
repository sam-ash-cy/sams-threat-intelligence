# Watch Products; Categories only group them

Status: Accepted. How the Catalog gets into the database is refined by ADR-0036: the YAML is seeded once, then imported on demand. "Categories are flat" and "a Category's view is everything attached to its Products" are superseded by ADR-0039: Categories form a tree and have one of four kinds. Products are still what is watched.

The thing being watched is a **Product** (PHP, WordPress, the Elementor plugin, `laravel/framework`), not a Category. A Category is a label that groups Products for browsing, and a Product can sit in several Categories (Laravel is in both "PHP frameworks" and "Web frameworks"). Advisories and Bulletins attach to Products; a Category's view is everything attached to its Products. Categories are flat, with no nesting.

The first sketch made Category the unit that owned its Sources. That was dropped because two Categories sharing a Product would fetch and store the same data twice, and it breaks down once a Category holds many Products.

There is one shared Catalog, curated by the Admin (ADR-0015). During the testing phase it is written in `catalog/*.yaml` and loaded into the database when the server starts. ADR-0017 changes this for the scale phase.

## Security

Catalog files are untrusted input: strict zod schemas reject unknown keys, the file size is capped, and feed URLs must be public https URLs. See ADR-0022.
