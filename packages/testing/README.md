# @sti/testing

Test helpers (ADR-0021). Only test files import this package.

- **Builders** with valid defaults: `aCatalog()`, `aProduct()`, `aCategory()`, and Identifier helpers `pkg()`, `cpe()`, `githubRepo()`, `cveName()`, `wordpressPlugin()`, `keyword()`.
- **Network guard**: preloaded for every test file through `bunfig.toml`. Any `fetch`, socket, WebSocket or `node:http(s)` request to a non-loopback host throws `NetworkBlockedError`.

The per-file test database is `createTestDb()` from `@sti/db/testing`.
