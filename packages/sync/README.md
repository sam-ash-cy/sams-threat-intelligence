# @sti/sync

Runs Syncs (ADR-0008, ADR-0013, ADR-0023). The Source interface and the runtime-neutral fetch layer are in `@sti/core`; storage is in `@sti/db`. This package joins them with Bun's DNS, the schedule and the CLI. Bun-only; never imported by the website.

Every file is listed in the root README's "Where everything is".

To add a Source, write it in `@sti/core` (`src/sources/adapters/<source-id>/`), test it against recorded responses in `fixtures/` with `syncSourceWithFakes` or `runSourceWithFakeNetwork` from `@sti/testing`, and add it to `registeredSources()`. Feed Sources need no registration: each feed in the Catalog is one (ADR-0027). After a feed Source's Sync, the runner rebuilds its Bulletins (ADR-0012).
