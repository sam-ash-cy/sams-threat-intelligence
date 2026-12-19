# @sti/server

Placeholder: not built yet.

A long-running Bun process (ADR-0001, ADR-0019) running Hono on `Bun.serve`. It will serve:

- the read-only public API that the website, and later native apps, call. It is rate-limited and cacheable (ADR-0015).
- the Admin API: Catalog editing, Suggestions and Source health, behind the single Admin login (ADR-0015, ADR-0022).
- the scheduled worker that runs Syncs (ADR-0008).

All third-party API keys live here only (ADR-0010). It will read configuration with `loadEnv` from `@sti/core` and open the database with `openDb` from `@sti/db`.
