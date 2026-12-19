# @sti/testing

Test helpers (ADR-0021). Only test files import this package.

- **Builders** with valid defaults: `aCatalog()`, `aProduct()`, `aCategory()`, and Identifier helpers `pkg()`, `cpe()`, `githubRepo()`, `cveName()`, `wordpressPlugin()`, `keyword()`.
- **Network guard**: preloaded for every test file through `bunfig.toml`. Any `fetch`, socket, WebSocket or `node:http(s)` request to a non-loopback host throws `NetworkBlockedError`.

- **Fake Source network**: `createFakeFetch(routes)` answers from recorded responses and records each request; `fakeResolveHostAddresses(table)` is a DNS table; `jsonResponse()` and `neverRespond` build responses.
- **Adapter runs**: `syncSourceWithFakes(source, { routes, now, key?, cursor?, validators? })` runs one adapter through the real fetch layer (rate limit, retries, Retry-After, ETag, key header) with a fake network and a fake clock, and returns its drafts, cursor, error, requests and when each was sent.
- **Example Source**: `exampleSource`, a made-up paged API with fixtures in `src/example-source/fixtures/`, used to test the whole Sync pipeline. It is not a real provider.
- **Advisory drafts**: `aDraft(origin)` builds an Advisory draft for merge tests. `src/advisory-fixtures/` holds trimmed CVE List, NVD, GitHub, OSV and KEV records with test-only readers (`fixtureAdvisoryDraftReaders`) that show how each kind of Source maps to a draft (ADR-0026). `exampleAdvisoryDraftReader` reads the Example Source.

The per-file test database is `createTestDb()` from `@sti/db/testing`.
