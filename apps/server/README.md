# @sti/server

A long-running Node process (ADR-0001) that serves:

- the read-only public API that the website, and later native apps, call. It is rate-limited and cacheable (ADR-0015).
- the Admin API: Catalog editing, Suggestions and Source health, behind the single Admin login (ADR-0015).
- the scheduled worker that runs Syncs (ADR-0008).

All third-party API keys live here only (ADR-0010).
