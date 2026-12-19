# One Source interface for per-Product queries and bulk Syncs

Status: Accepted. Refined by ADR-0023, which records the interface as built: the cursor is the generator's return value, and each Source declares its allowed hosts, attribution and key header.

Every Source adapter in `packages/core` implements the same interface. It is designed now so the scale phase (ADR-0018) only adds adapters, without changing anything that calls them:

```ts
interface Source {
  id: string; // "osv", "nvd", "cve-list", "feed:<url>", ...
  route: "aggregator" | "feed" | "keyed" | "scrape";
  key: "none" | "optional" | "required";
  rateLimit: { requests: number; perSeconds: number };
  sync(input: {
    cursor: Cursor | null; // where the last successful Sync stopped
    identifiers: Identifier[]; // what the Catalog wants; bulk Sources ignore it
    request: ConditionalFetch; // shared fetch with ETag/Last-Modified and throttling
  }): AsyncIterable<SourceRecordDraft>; // the runner stores these and saves the new cursor
}
```

Two rules come with it:

- **A Source only fetches and translates.** It never decides which Product a record belongs to. The matcher does that afterwards from stored Source Records (ADR-0005, ADR-0007). The one exception is a feed, whose Bulletins belong to the Product that owns it (ADR-0012).
- **Throttling, retries, conditional requests and cursor saving live in the shared runner,** so an adapter is a small, testable translation. Each adapter is tested against recorded real responses kept as files in the repository.

## Security

The runner, not each adapter, owns the host allow-list, timeouts, size limits and redirect checks. Tests use recorded responses and the test network guard blocks live calls (ADR-0021, ADR-0022).

As built (ADR-0023), every hop is also checked against the Source's own host allow-list and DNS-checked for private addresses. Adapters never see their API key: the fetch layer adds it as a header and drops it on a cross-host redirect.
