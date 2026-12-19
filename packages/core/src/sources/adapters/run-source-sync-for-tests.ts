import { createFakeFetch, type FakeRoute, fakeResolveHostAddresses } from "@sti/testing";
import type { Identifier } from "../../domain/identifier.ts";
import type { SourceRecordDraft } from "../../domain/source.ts";
import { type ConditionalValidators, createConditionalFetch } from "../conditional-fetch.ts";
import type { Source, SyncCursor } from "../source.ts";
import { createSourceRateLimiter } from "../source-rate-limiter.ts";
import type { SyncClock } from "../sync-clock.ts";

/**
 * Runs a real Source adapter in a test, through the real fetch layer
 * (`createConditionalFetch`: host allow-list, retries, Retry-After, ETag)
 * with a fake network answering from recorded fixtures (ADR-0021). Time is
 * fake too, so retries and Retry-After waits cost nothing. Only used by tests.
 */

export interface SourceSyncTestRun {
  readonly drafts: SourceRecordDraft[];
  /** The generator's return value: the cursor the runner would save. */
  readonly cursor: SyncCursor | undefined;
  readonly calls: ReturnType<typeof createFakeFetch>["calls"];
  /** Every wait the fetch layer asked for (backoff and Retry-After), in ms. */
  readonly sleeps: number[];
  readonly validators: ConditionalValidators;
}

export async function runSourceSyncForTests(
  source: Source,
  options: {
    readonly routes: Readonly<Record<string, FakeRoute>>;
    readonly now: Date;
    readonly cursor?: SyncCursor | null;
    readonly identifiers?: readonly Identifier[];
    readonly validators?: ConditionalValidators;
    /** The fetch layer's body size limit; tests of oversized downloads shrink it. */
    readonly maxBodyBytes?: number;
  },
): Promise<SourceSyncTestRun> {
  let time = options.now.getTime();
  const sleeps: number[] = [];
  const clock: SyncClock = {
    now: () => new Date(time),
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
    },
  };
  const { fetch, calls } = createFakeFetch(options.routes);
  const session = createConditionalFetch({
    allowedHosts: source.allowedHosts,
    guard: {
      fetch,
      resolveHostAddresses: fakeResolveHostAddresses(),
      userAgent: "sti-sync/test",
      timeoutMs: 5_000,
      maxBodyBytes: options.maxBodyBytes ?? 20 * 1024 * 1024,
      maxRedirects: 3,
    },
    limiter: createSourceRateLimiter({ requests: 10_000, perSeconds: 1 }, clock),
    clock,
    key: null,
    keyPlacement: source.keyPlacement,
    validators: options.validators ?? { etag: null, lastModified: null },
    retry: { maxRetries: 2, baseDelayMs: 100, maxRetryWaitMs: 60_000 },
  });
  const generator = source.sync({
    cursor: options.cursor ?? null,
    identifiers: options.identifiers ?? [],
    request: session.request,
    hasKey: false,
    now: options.now,
  });
  const drafts: SourceRecordDraft[] = [];
  let next = await generator.next();
  while (next.done !== true) {
    drafts.push(next.value);
    next = await generator.next();
  }
  return { drafts, cursor: next.value, calls, sleeps, validators: session.validators() };
}
