# @sti/server

The web server: Hono on `Bun.serve` (ADR-0001, ADR-0019).

**Now:** the public read API under `/api` (ADR-0029), a placeholder page at `/` listing the Catalog, the same data as JSON at `/api/catalog`, and `/health`. Run it with `bun run dev` (PGlite) or `bun run site:up` (Docker with Postgres); see the root README.

```
src/start-server.ts                 entry point: reads settings, opens the database, listens
src/create-app.ts                   every route, the security headers and error answers; takes the database as a parameter
src/api/create-api-routes.ts        the public read API: validation, responses, cache headers
src/read-catalog-overview.ts        query: each Category with its Products
src/pages/catalog-overview-page.ts  the HTML for /, with every value escaped
```

**Later waves add:**

- per-IP rate limits on the public API (ADR-0015, ADR-0022).
- the Admin API: Catalog editing, Suggestions and Source health, behind the single Admin login (ADR-0015, ADR-0022).
- the scheduled worker that runs Syncs (ADR-0008).

All third-party API keys live here only (ADR-0010).
