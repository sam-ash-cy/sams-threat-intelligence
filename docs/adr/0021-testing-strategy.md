# Testing strategy: many fast unit tests, isolated DB tests, no network

Status: Accepted.

The suite should stay fast and trustworthy when it holds thousands of tests. All tests run on `bun test` (ADR-0019).

## The pyramid

1. **Unit tests, most of them.** Pure functions and modules with no database and no network: domain rules, zod schemas, the catalog parser, and each Source adapter translating recorded responses. They run in milliseconds.
2. **DB tests.** Anything that needs SQL: the catalog loader, repositories, constraints. Named `*.db.test.ts`.
3. **A few end-to-end tests** of the server and website, added when those exist.

## Conventions

- **Colocated:** `foo.ts` is tested by `foo.test.ts` (or `foo.db.test.ts`) beside it.
- **Builders keep tests short.** `@sti/testing` has builders with valid defaults, so a test states only what it is about: `aCatalog().withProduct(aProduct().named("Laravel").withIdentifier(pkg("Packagist", "laravel/framework")))`.
- **One database per DB test file.** `createTestDb()` from `@sti/db/testing` returns a fresh, migrated, in-memory PGlite restored from a cached template (about 0.25 s; ADR-0020). Tests in the file share it and reset tables in `beforeEach` where needed. Files never share a database, so any file can run in any worker or shard.
- **Source adapters are tested against recorded responses** kept as files in the repository (ADR-0013). Recording is a deliberate, manual step, never part of a test run.

## No real network

A preload script (`bunfig.toml` → `packages/testing/src/test-preload.ts`) replaces `fetch`, `WebSocket`, `Bun.connect`, `node:net` and `node:http(s)` with guards that throw `NetworkBlockedError` for anything but loopback. A test that would reach the internet fails at once instead of being slow, flaky or leaking data. Code under test takes its fetch function as a parameter, so tests pass a fake.

## Commands and CI

- `bun test` runs everything; `bun run test:unit` and `bun run test:db` run one layer; `bun run test:parallel` uses every core.
- In CI, unit tests run as a matrix of shards (`--shard=i/n`) balanced by a committed timings file (`test-timings.json`, refreshed with `bun run test:timings`); DB tests run in their own job, plus once against a real Postgres server through `Bun.sql`.
- Each job writes lcov; `scripts/merge-coverage.ts` merges them and fails below the thresholds it defines (lines 90%, functions 80%). Coverage is a floor, not a goal: tests are written for behaviour, not for numbers.
- `test.only` fails the run in CI (Bun refuses it when `CI=true`), and Biome's `noFocusedTests` catches it before that.

## Considered options

- **Vitest.** Capable, but a second tool when `bun test` is built in and faster on Bun.
- **One shared database for all DB tests, cleaned between tests.** Forces serial runs and order-dependent failures. Rejected.
- **Mocking the database.** Tests would pass while real SQL fails. DB tests use real Postgres (PGlite) instead.

## Security

Blocking the network in tests means fixtures, not live calls, so no test can leak a key or depend on a hostile upstream response. See ADR-0022.
