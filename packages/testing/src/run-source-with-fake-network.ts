import {
  type ConditionalValidators,
  createConditionalFetch,
  createSourceRateLimiter,
  type Identifier,
  type Secret,
  type Source,
  type SourceRecordDraft,
  type SyncClock,
  type SyncCursor,
  type WatchAllKind,
} from "@sti/core";
import {
  createFakeFetch,
  type FakeFetchCall,
  type FakeRoute,
  fakeResolveHostAddresses,
} from "./fake-source-network.ts";

/**
 * Runs one Source adapter's `sync()` through the real guarded fetch layer
 * (SSRF checks, allow-list, size limit, ETag, key header), answered by a fake
 * network, without a database. Adapter tests use it to check translation and
 * the fetch rules together (ADR-0013, ADR-0021).
 */

export interface FakeNetworkRun {
  readonly drafts: SourceRecordDraft[];
  /** What `sync()` returned: the new cursor, or undefined to keep the old one. */
  readonly cursor: SyncCursor | undefined;
  /** The ETag / Last-Modified the runner would save. */
  readonly validators: ConditionalValidators;
  readonly calls: FakeFetchCall[];
}

export interface FakeNetworkOptions {
  readonly routes: Readonly<Record<string, FakeRoute>>;
  /** Host name to addresses, for hosts that should not resolve to a public address. */
  readonly dns?: Readonly<Record<string, readonly string[]>>;
  readonly key?: Secret | null;
  readonly validators?: ConditionalValidators;
  readonly cursor?: SyncCursor | null;
  readonly identifiers?: readonly Identifier[];
  readonly watchAll?: readonly WatchAllKind[];
  readonly now?: Date;
  /** Defaults to the Source's own limit, else 20 MiB like the runner. */
  readonly maxBodyBytes?: number;
}

export async function runSourceWithFakeNetwork(
  source: Source,
  options: FakeNetworkOptions,
): Promise<FakeNetworkRun> {
  const now = options.now ?? new Date("2026-12-19T12:00:00Z");
  let time = now.getTime();
  const clock: SyncClock = {
    now: () => new Date(time),
    sleep: async (ms) => {
      time += ms;
    },
  };
  const { fetch, calls } = createFakeFetch(options.routes);
  const key = options.key ?? null;
  const session = createConditionalFetch({
    allowedHosts: source.allowedHosts,
    guard: {
      fetch,
      resolveHostAddresses: fakeResolveHostAddresses(options.dns),
      userAgent: "sti-sync/test",
      timeoutMs: source.timeoutMs ?? 1_000,
      maxBodyBytes: options.maxBodyBytes ?? source.maxResponseBytes ?? 20 * 1024 * 1024,
      maxRedirects: 3,
    },
    limiter: createSourceRateLimiter({ requests: 1_000, perSeconds: 1 }, clock),
    clock,
    key,
    keyPlacement: source.keyPlacement,
    validators: options.validators ?? { etag: null, lastModified: null },
    retry: { maxRetries: 1, baseDelayMs: 1, maxRetryWaitMs: 1_000 },
  });
  const generator = source.sync({
    cursor: options.cursor ?? null,
    identifiers: options.identifiers ?? [],
    watchAll: options.watchAll ?? [],
    request: session.request,
    hasKey: key !== null,
    now,
  });
  const drafts: SourceRecordDraft[] = [];
  for (;;) {
    const next = await generator.next();
    if (next.done === true) {
      return { drafts, cursor: next.value, validators: session.validators(), calls };
    }
    drafts.push(next.value);
  }
}
