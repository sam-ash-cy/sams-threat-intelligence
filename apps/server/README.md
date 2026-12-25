# @sti/server

The web server: Hono on `Bun.serve`.

It serves the public read API under `/api` with a per-IP rate limit, the Admin API under `/api/admin` behind the single Admin login, Suggestions, Atom feeds, the sitemap and page heads, `/health` and `/health/sync`, and the built website (`apps/web/dist`) for every other path. It also starts the Sync schedule. Run it with `bun run dev` (PGlite) or `bun run site:up` (Docker with Postgres).

Every file is listed in the root README's "Where everything is".

All third-party API keys live here only.
