# @sti/sync

Runs Syncs (ADR-0008, ADR-0013, ADR-0023). The Source interface and the runtime-neutral fetch layer are in `@sti/core`; storage is in `@sti/db`. This package joins them with Bun's DNS, the schedule and the CLI. Bun-only; never imported by the website.

```
src/create-sync-runner.ts            createSyncRunner(deps).runSource(source) / .runSources(sources); stores records and skips
src/start-sync-schedule.ts           startSyncSchedule(...): each Source on its own timer
src/start-server-sync-schedule.ts    startServerSyncSchedule(db, env): the hook apps/server calls
src/run-sync-command.ts              runSyncCommand(...): what `bun run sync [sourceId]` does
src/cli/sync.ts                      the `bun run sync` command
src/create-advisory-rebuilder.ts     createAdvisoryRebuilder(...): rebuilds Advisories after a Sync; retries after a failure
src/registered-advisory-draft-readers.ts  registeredAdvisoryDraftReaders(): each Source's AdvisoryDraftReader (ADR-0026)
src/cli/rebuild-advisories.ts        the `bun run rebuild-advisories` command
src/registered-sources.ts            registeredSources(): the fixed Sources (NVD, GitHub Advisories, CISA KEV, Wordfence, CVE List, OSV)
src/read-sources-to-run.ts           readSourcesToRun(db): registered Sources plus one feed Source per Catalog feed
src/source-keys-from-env.ts          sourceKeysFromEnv(env): API keys by Source ID (ADR-0010)
src/resolve-host-addresses.ts        DNS lookup of every address, for the SSRF check
src/sync-settings.ts                 timeouts, size limits, lease length, the generic User-Agent
```

To add a Source, write it in `@sti/core` (`src/sources/adapters/<source-id>/`), test it against recorded responses in `fixtures/` with `syncSourceWithFakes` or `runSourceWithFakeNetwork` from `@sti/testing`, and add it to `registeredSources()`. Feed Sources need no registration: each feed in the Catalog is one (ADR-0027). After a feed Source's Sync, the runner rebuilds its Bulletins (ADR-0012).
