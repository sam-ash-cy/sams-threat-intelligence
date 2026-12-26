import {
  createConditionalFetch,
  createSourceRateLimiter,
  type Identifier,
  type RetryPolicy,
  Secret,
  type Source,
  type SourceRecordDraft,
  type SourceSkip,
  type SyncClock,
  type SyncCursor,
} from "@sti/core";
import {
  createFakeFetch,
  type FakeFetchCall,
  type FakeRoute,
  fakeResolveHostAddresses,
} from "./fake-source-network.ts";

/**
 * Runs one Source adapter's `sync()` through the real fetch layer (rate limit,
 * retries, Retry-After, ETag, the key header, the SSRF guard), but with a fake
 * network, fake DNS and a fake clock. Adapter tests use it to check
 * paging, throttling and rate-limit handling without a database.
 */

export interface SyncWithFakesOptions {
  readonly routes: Readonly<Record<string, FakeRoute>>;
  readonly cursor?: SyncCursor | null;
  /** The Source's API key, or none. */
  readonly key?: string | null;
  readonly now: Date;
  readonly identifiers?: readonly Identifier[];
  readonly validators?: { readonly etag: string | null; readonly lastModified: string | null };
  readonly retry?: RetryPolicy;
  /** The fetch layer's body size limit (20 MiB, as in production); tests of oversized downloads shrink it. */
  readonly maxBodyBytes?: number;
}

export interface SyncWithFakesResult {
  readonly drafts: SourceRecordDraft[];
  /** The generator's return value; undefined when it kept the old cursor or threw. */
  readonly cursor: SyncCursor | undefined;
  /** What the Sync threw, if it did. Drafts yielded before it are kept. */
  readonly error: unknown;
  readonly calls: FakeFetchCall[];
  /** Fake time spent: rate-limit waits, backoff and Retry-After. */
  readonly elapsedMs: number;
  /** When each request was sent, in ms since `now`. */
  readonly sentAtMs: number[];
  readonly validators: { readonly etag: string | null; readonly lastModified: string | null };
  /** What the Source noted it left out, in order (`note` in its sync input). */
  readonly notes: string[];
  /** What the Source recorded as skipped (`recordSkip` in its sync input). */
  readonly skips: SourceSkip[];
}

/** A clock that only moves when something sleeps. */
export function fakeSyncClock(start: Date): SyncClock {
  let time = start.getTime();
  return {
    now: () => new Date(time),
    sleep: async (ms) => {
      time += ms;
    },
  };
}

export async function syncSourceWithFakes(
  source: Source,
  options: SyncWithFakesOptions,
): Promise<SyncWithFakesResult> {
  const clock = fakeSyncClock(options.now);
  const start = options.now.getTime();
  const sentAtMs: number[] = [];
  const timed: Record<string, FakeRoute> = {};
  for (const [key, route] of Object.entries(options.routes)) {
    const answers = Array.isArray(route) ? route : [route];
    timed[key] = answers.map((answer) => (call: FakeFetchCall) => {
      sentAtMs.push(clock.now().getTime() - start);
      return typeof answer === "function" ? answer(call) : (answer.clone() as Response);
    });
  }
  const { fetch, calls } = createFakeFetch(timed);
  const key = options.key === undefined || options.key === null ? null : new Secret(options.key);
  const limit = key !== null ? (source.rateLimitWithKey ?? source.rateLimit) : source.rateLimit;
  const session = createConditionalFetch({
    allowedHosts: source.allowedHosts,
    guard: {
      fetch,
      resolveHostAddresses: fakeResolveHostAddresses(),
      userAgent: "sti-test",
      timeoutMs: 5_000,
      maxBodyBytes: options.maxBodyBytes ?? 20 * 1024 * 1024,
      maxRedirects: 3,
    },
    limiter: createSourceRateLimiter(limit, clock),
    clock,
    key,
    keyPlacement: source.keyPlacement,
    validators: options.validators ?? { etag: null, lastModified: null },
    retry: options.retry ?? { maxRetries: 2, baseDelayMs: 1_000, maxRetryWaitMs: 120_000 },
  });

  const drafts: SourceRecordDraft[] = [];
  const notes: string[] = [];
  const skips: SourceSkip[] = [];
  let cursor: SyncCursor | undefined;
  let error: unknown;
  try {
    const generator = source.sync({
      cursor: options.cursor ?? null,
      readIdentifiers: async () => options.identifiers ?? [],
      request: session.request,
      hasKey: key !== null,
      now: options.now,
      note: (message) => notes.push(message),
      recordSkip: (skip) => skips.push(skip),
    });
    for (;;) {
      const next = await generator.next();
      if (next.done === true) {
        cursor = next.value;
        break;
      }
      drafts.push(next.value);
    }
  } catch (caught) {
    error = caught;
  }
  return {
    drafts,
    cursor,
    error,
    calls,
    elapsedMs: clock.now().getTime() - start,
    sentAtMs,
    validators: session.validators(),
    notes,
    skips,
  };
}
