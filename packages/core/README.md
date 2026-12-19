# @sti/core

The domain, with no web framework and no runtime-specific APIs inside (ADR-0003, ADR-0019): the server, scripts, tests, the website and a future native app can all import it. Its only dependency is `zod`.

```
src/
  domain/     Product, Category, Identifier (kinds, tiers, keys), Advisory, Alias, Severity, Match, Bulletin, Source Record, Coverage
  catalog/    zod schema and parser for catalog seed files, with errors that name the bad entry
  config/     loadEnv (zod-validated environment) and Secret (never prints its value)
  security/   checkPublicHttpsUrl (static SSRF checks for URLs we will fetch), isPublicIpAddress (checks resolved addresses)
  sources/    the Source interface (ADR-0013, ADR-0023) and the runtime-neutral fetch layer:
              fetchWithSsrfGuard, createConditionalFetch (rate limit, retries, Retry-After, ETag, key),
              createSourceRateLimiter, parseRetryAfter, SourceFetchError, checkSourceRecordDraft,
              summarizeSyncError, systemClock
  sources/adapters/  one folder per Source, each with its recorded fixtures: nvd/, github-advisories/,
              cisa-kev/; readResponseShape checks a response against a zod schema
```

`fetch`, DNS and the clock are always passed in, so nothing here depends on Bun; the DNS resolver and the runner live in `@sti/sync`.

Planned for later waves: `merge/` (ADR-0007), `matching/` (ADR-0005). Storage lives in `@sti/db`, so core stays free of database drivers.
