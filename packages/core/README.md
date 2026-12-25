# @sti/core

The domain, with no web framework and no runtime-specific APIs inside (ADR-0003, ADR-0019): the server, scripts, tests, the website and a future native app can all import it. Its dependencies are `zod`, `fast-xml-parser` (for feeds, with entities off; ADR-0022, ADR-0027) and `openpgp` (CSAF signatures, ADR-0046).

Every file is listed in the root README's "Where everything is".

`fetch`, DNS and the clock are always passed in, so nothing here depends on Bun; the DNS resolver and the runner live in `@sti/sync`.

Source adapters live in `sources/adapters/`. Storage lives in `@sti/db`, so core stays free of database drivers.
