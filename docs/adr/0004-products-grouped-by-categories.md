# Watch Products; Categories only group them

The thing being watched is a **Product** (PHP, WordPress, the Elementor plugin, `laravel/framework`), not a Category. A Category is a label that groups Products for browsing, and a Product can sit in several Categories (Laravel is in both "PHP frameworks" and "Web frameworks"). Advisories attach to Products; a Category's view is all the Advisories of its Products. Categories are flat, with no nesting.

The first sketch made Category the unit that owned its Sources. That was dropped because two Categories sharing a Product would fetch and store the same data twice, and it breaks down once a Category holds many Products.

During the testing phase the Catalog is written in `catalog/*.yaml` and loaded into the database when the server starts. ADR-0012 changes this for the scale phase.
