# @sti/server

The web server: Hono on `Bun.serve` (ADR-0001, ADR-0019).

**Now:** a placeholder page at `/` listing the Catalog, the same data as JSON at `/api/catalog`, and `/health`. Run it with `bun run dev` (PGlite) or `bun run site:up` (Docker with Postgres); see the root README.

```
src/start-server.ts                 entry point: reads settings, opens the database, listens
src/create-app.ts                   every route and the security headers; takes the database as a parameter
src/read-catalog-overview.ts        query: each Category with its Products
src/pages/catalog-overview-page.ts  the HTML for /, with every value escaped
```

**Later waves add:**

- the read-only public API that the website, and later native apps, call. It is rate-limited and cacheable (ADR-0015).
- the Admin API: Catalog editing, Suggestions and Source health, behind the single Admin login (ADR-0015, ADR-0022).
- the scheduled worker that runs Syncs (ADR-0008).

All third-party API keys live here only (ADR-0010).
