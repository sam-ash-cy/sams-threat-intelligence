# Product names by slug for the Following list

Status: Accepted. Refines ADR-0029.

Following is kept in the browser as Product slugs (ADR-0015), so the Following page had only slugs to show. It now reads names from `GET /api/products?slug=`, a comma list of up to 200 slugs, the same cap as `product=` on the other routes, so the list is one request.

The response is `{ items: [{ slug, name }] }`, by name. A slug not in the Catalog is left out, not an error: the page lists it as "no longer tracked", without a link, and it can still be unfollowed. Only the first 200 followed Products are named, the same ones whose Advisories the page shows; the rest show their slug. The query is checked with zod and the route is cached and rate-limited like every other (ADR-0029).

## Considered options

- **Keep the name in the browser when following.** No new route, but names go stale when the Catalog renames a Product, and imported lists have none.
- **One `GET /api/products/:slug` per followed Product.** Works today, but makes up to 200 requests and counts each against the rate limit.
- **A 404 for unknown slugs.** One retired Product would then hide every other name.
