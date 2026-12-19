# @sti/core

The domain, with no web framework and no runtime-specific APIs inside (ADR-0003, ADR-0019): the server, scripts, tests, the website and a future native app can all import it. Its dependencies are `zod` and `fast-xml-parser` (for feeds, with entities off; ADR-0022, ADR-0027).

```
src/
  domain/     Product, Category, Identifier (kinds, tiers, keys), Advisory, Alias, Severity, Match, Bulletin, Source Record, Coverage
  catalog/    zod schema and parser for catalog seed files, with errors that name the bad entry
  config/     loadEnv (zod-validated environment) and Secret (never prints its value)
  security/   checkPublicHttpsUrl (static SSRF checks for URLs we will fetch), isPublicIpAddress (checks resolved addresses)
  sources/    the Source interface (ADR-0013, ADR-0023) and the runtime-neutral fetch layer:
              fetchWithSsrfGuard (a buffered or streamed body), createConditionalFetch (rate limit, retries, Retry-After, ETag, key),
              createSourceRateLimiter, parseRetryAfter, SourceFetchError, checkSourceRecordDraft, isValidSourceSkip,
              summarizeSyncError, systemClock
  merge/      the Advisory draft and its check (ADR-0026), groupDraftsByAlias (flags two CVEs instead
              of merging), mergeAdvisoryDrafts (severity, title, dates, Exploited: ADR-0007),
              cveIdsInLatestKevCatalog (Exploited only while in the latest KEV catalog)
  matching/   matchAdvisoryToProducts (exact, name, possible: ADR-0005), cpePrefixCovers,
              wordpressSlugsFromReferences
  sources/adapters/  one folder per Source, each with its recorded fixtures: nvd/, github-advisories/,
              cisa-kev/, cve-list/ (and readZipEntries for its delta zips), osv/;
              readResponseShape checks a response against a zod schema
              Each Advisory Source also has `<adapter>-advisory-draft-reader.ts` (ADR-0026);
              read-source-fields.ts reads shared dates, English text and CVE IDs
  sources/adapters/   one folder per Source adapter, with its recorded fixtures:
    product-feeds/      RSS/Atom feeds from the Catalog, as Bulletins (ADR-0012, ADR-0027)
    wordfence/          Wordfence Intelligence v3, keyed, read as a stream (ADR-0010, ADR-0027)
```

`fetch`, DNS and the clock are always passed in, so nothing here depends on Bun; the DNS resolver and the runner live in `@sti/sync`.

Source adapters live in `sources/adapters/`. Storage lives in `@sti/db`, so core stays free of database drivers.
