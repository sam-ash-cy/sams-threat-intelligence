# Open the site to the public last, after every other decision is built

Status: Accepted. Supersedes the build order in ADR-0015, ADR-0017 and ADR-0018: what they decide stays, only when it is built changes. The work between the scale phase and the launch is ordered in `docs/roadmap.md`; step 4 is detailed by ADR-0055. ADR-0054 proposes moving accounts and alerts before the launch; until it is accepted, the line below stands.

ADR-0017 and ADR-0018 said the scale phase comes "last, after the public MVP works with a handful of Products". Two things argue against that. The Admin's Catalog editor and approved Suggestions (ADR-0015) need the Catalog in the database (ADR-0017) to have somewhere to write; built on the YAML files first, that work would be thrown away. And the site's purpose is thousands of Products; opening it with a handful would show visitors something it is not.

So the public MVP, the moment the site opens to everyone, is the last step. Everything before it runs for the Admin alone, as in the testing phase.

## Order

1. **Finish the testing phase:** each Product's Source coverage and typed references (Advisory, Patch, Exploit, Other), the small website follow-ups and known bugs.
2. **Scale:** the Catalog lives in the database (ADR-0017), then Sources sync in bulk and match locally (ADR-0018).
3. **Admin and Suggestions:** the Admin login, the `/admin` area and `/suggest` (ADR-0015, ADR-0016, ADR-0022), writing to the Catalog in the database.
4. **Public MVP, last:** hosting, rate-limit counts shared between server instances, the trusted proxy header (ADR-0029), and opening the site to everyone.

Accounts, alerts and Following across devices still come after the public MVP (ADR-0015).

## Considered options

- **Keep the order: MVP, then scale.** Faster to a public site, but the Catalog editor would be built twice, and the public site would cover only a handful of Products.
- **Move only the Catalog-in-the-database ahead of the MVP, keep bulk Sync last.** Fixes the editor, but per-Product Syncs do not survive thousands of Products (ADR-0018), so the site would open unable to grow.

## Consequences

The site stays private for longer. Nothing public depends on it yet.
