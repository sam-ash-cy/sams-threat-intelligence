# @sti/core

The domain, with no web framework and no runtime-specific APIs inside (ADR-0003, ADR-0019): the server, scripts, tests, the website and a future native app can all import it. Its only dependency is `zod`.

```
src/
  domain/     Product, Category, Identifier (kinds, tiers, keys), Advisory, Alias, Severity, Match, Bulletin, Source Record, Coverage
  catalog/    zod schema and parser for catalog seed files, with errors that name the bad entry
  config/     loadEnv (zod-validated environment) and Secret (never prints its value)
  security/   checkPublicHttpsUrl (static SSRF checks for URLs we will fetch)
```

Planned for later waves: `sources/` (the Source interface, ADR-0013, and adapters), `merge/` (ADR-0007), `matching/` (ADR-0005). Storage lives in `@sti/db`, so core stays free of database drivers.
