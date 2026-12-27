import {
  type ConditionalFetch,
  type ConditionalFetchSession,
  checkSourceDefinition,
  checkSourceRecordDraft,
  createConditionalFetch,
  createSourceRateLimiter,
  epssScoreSchema,
  type FetchFunction,
  isValidSourceSkip,
  type Logger,
  type ResolveHostAddresses,
  type Secret,
  type Source,
  type SourceRateLimiter,
  type SourceRecordDraft,
  type SourceSkip,
  type SyncClock,
  type SyncCursor,
  silentLogger,
  summarizeSyncError,
  weaknessCatalogEntrySchema,
} from "@sti/core";
import {
  acquireSyncLease,
  type CheckedSourceRecord,
  type Database,
  deleteUnseenSourceRecords,
  extendSyncLease,
  readCatalogIdentifiers,
  readCatalogWatchAll,
  readSyncState,
  rebuildThreatProfiles,
  recordSourceSkips,
  recordSyncFailure,
  recordSyncNeedsKey,
  recordSyncSuccess,
  registerSource,
  type StoredRecordCounts,
  storeBulletinsFromFeedRecords,
  storeEpssScores,
  storeLifecyclesFromRecords,
  storeSourceRecords,
  storeWeaknessCatalog,
} from "@sti/db";
import { DEFAULT_SYNC_SETTINGS, type SyncSettings } from "./sync-settings.ts";

/**
 * The shared Sync runner. For one Source it:
 *
 *   1. registers it and, if it needs a key that is not set, marks it
 *      "needs-key" and stops;
 *   2. takes the Source's lease, or reports "already-running";
 *   3. reads the cursor and ETag / Last-Modified of the last successful Sync;
 *   4. runs the adapter with the guarded, rate-limited fetch;
 *   5. checks each draft and stores it idempotently, in batches, and for a
 *      feed Source rebuilds its Bulletins from the stored records;
 *   6. on success saves the new cursor and marks the Source "working";
 *      on any failure marks it "failing" and leaves the cursor alone, so the
 *      next Sync asks again from the same place. Records fetched before the
 *      failure are kept: storing is idempotent, so fetching them twice is
 *      harmless.
 *
 * The lease is renewed around every request and batch. Aborting `signal`
 * (the schedule does on shutdown) stops the Sync at the next request or
 * record and records it as failed, releasing the lease.
 *
 * `runSources` runs several Sources at once, at most `settings.concurrency`.
 * Sources that share a host run one after another, so together they never
 * break that host's rate limit: each Source's limiter counts only its own
 * requests. One Source failing never stops the others, and outcomes come back
 * in the order given. Concurrent Syncs are safe on both drivers: PGlite runs
 * one query or transaction at a time, and `Bun.sql` gives each transaction its
 * own connection.
 */

export interface SyncRunnerDeps {
  readonly db: Database;
  readonly fetch: FetchFunction;
  readonly resolveHostAddresses: ResolveHostAddresses;
  readonly clock: SyncClock;
  /** API keys by Source ID (see `sourceKeysFromEnv`). */
  readonly keys: ReadonlyMap<string, Secret>;
  readonly settings?: Partial<SyncSettings>;
  /** Where progress and failures go. Never given keys or raw upstream text. */
  readonly log?: Logger;
}

export type SyncOutcome =
  | {
      readonly sourceId: string;
      readonly result: "succeeded";
      readonly records: StoredRecordCounts;
      readonly requests: number;
    }
  | {
      readonly sourceId: string;
      readonly result: "failed";
      readonly error: string;
      readonly records: StoredRecordCounts;
      readonly requests: number;
    }
  | {
      readonly sourceId: string;
      /** "not-started": the stop signal came before this Source's turn; its state is untouched. */
      readonly result: "needs-key" | "already-running" | "not-started";
    };

export interface RunSourceOptions {
  /** Aborting stops the Sync before its next request or record, as a failure. */
  readonly signal?: AbortSignal;
}

export interface SyncRunner {
  runSource(source: Source, options?: RunSourceOptions): Promise<SyncOutcome>;
  runSources(sources: readonly Source[], options?: RunSourceOptions): Promise<SyncOutcome[]>;
}

/** The runner's own reasons to stop a Sync; their messages are safe to store. */
export class SyncStoppedError extends Error {
  override name = "SyncStoppedError";
}

export class SyncLeaseLostError extends SyncStoppedError {
  constructor(sourceId: string) {
    super(
      `Source "${sourceId}": another run took over the Sync lease, so its results were not saved`,
    );
    this.name = "SyncLeaseLostError";
  }
}

export class SyncCancelledError extends SyncStoppedError {
  constructor(sourceId: string) {
    super(`Source "${sourceId}": the Sync was stopped because the server is shutting down`);
    this.name = "SyncCancelledError";
  }
}

const NO_RECORDS: StoredRecordCounts = { inserted: 0, updated: 0, unchanged: 0 };

function addCounts(a: StoredRecordCounts, b: StoredRecordCounts): StoredRecordCounts {
  return {
    inserted: a.inserted + b.inserted,
    updated: a.updated + b.updated,
    unchanged: a.unchanged + b.unchanged,
  };
}

export function createSyncRunner(deps: SyncRunnerDeps): SyncRunner {
  const settings: SyncSettings = { ...DEFAULT_SYNC_SETTINGS, ...deps.settings };
  const log = deps.log ?? silentLogger;
  // One limiter per Source for the life of the process, so back-to-back Syncs
  // share the Source's rate limit.
  const limiters = new Map<string, SourceRateLimiter>();
  const limiterFor = (source: Source, hasKey: boolean) => {
    let limiter = limiters.get(source.id);
    if (limiter === undefined) {
      // A key that raises the limit. Keys are fixed for the life of the process.
      const limit = hasKey ? (source.rateLimitWithKey ?? source.rateLimit) : source.rateLimit;
      limiter = createSourceRateLimiter(limit, deps.clock);
      limiters.set(source.id, limiter);
    }
    return limiter;
  };

  async function syncWithLease(
    source: Source,
    key: Secret | null,
    token: string,
    progress: { records: StoredRecordCounts; session?: ConditionalFetchSession },
    signal: AbortSignal | undefined,
  ): Promise<void> {
    const { db, clock } = deps;

    // The lease is renewed as the Sync goes, around every request and batch,
    // so a slow, rate-limited Sync that stores few records never loses it.
    const startedAt = clock.now().getTime();
    let leaseRenewedAt = startedAt;
    let progressAt = startedAt;
    // A line now and then, so a long Sync shows it is moving. Counts only, never upstream text.
    const logProgress = () => {
      const now = clock.now().getTime();
      if (now - progressAt < settings.progressEveryMs) return;
      progressAt = now;
      const r = progress.records;
      log.info(
        `${source.id}: running, ${session.requestCount()} requests, ` +
          `${r.inserted + r.updated + r.unchanged} records stored, ${Math.round((now - startedAt) / 1000)} s`,
        { sourceId: source.id },
      );
    };
    const keepLease = async (force: boolean) => {
      if (signal?.aborted === true) throw new SyncCancelledError(source.id);
      const now = clock.now();
      if (!force && now.getTime() - leaseRenewedAt < settings.leaseMs / 3) return;
      if (!(await extendSyncLease(db, source.id, token, now, settings.leaseMs))) {
        throw new SyncLeaseLostError(source.id);
      }
      leaseRenewedAt = now.getTime();
    };

    const state = await readSyncState(db, source.id);
    const watchAll = await readCatalogWatchAll(db);
    const session = createConditionalFetch({
      allowedHosts: source.allowedHosts,
      guard: {
        fetch: deps.fetch,
        resolveHostAddresses: deps.resolveHostAddresses,
        userAgent: settings.userAgent,
        timeoutMs: source.timeoutMs ?? settings.timeoutMs,
        maxBodyBytes: source.maxResponseBytes ?? settings.maxBodyBytes,
        maxRedirects: settings.maxRedirects,
      },
      limiter: limiterFor(source, key !== null),
      clock,
      key,
      keyPlacement: source.keyPlacement,
      validators: state.validators,
      retry: settings.retry,
    });
    progress.session = session;
    const request: ConditionalFetch = {
      fetch: async (url, options) => {
        await keepLease(false);
        const response = await session.request.fetch(url, options);
        logProgress();
        try {
          await keepLease(false);
        } catch (error) {
          // Cancelled or lease lost: end a streamed body now, not at its timeout.
          await response.discardBody();
          throw error;
        }
        return response;
      },
    };

    // The EPSS file has hundreds of thousands of small rows: store more at once.
    const batchSize = settings.batchSize * (source.stores === "epss-scores" ? 10 : 1);
    let batch: CheckedSourceRecord[] = [];
    // What the Source left out, stored with each batch of records.
    let skips: SourceSkip[] = [];
    const flush = async () => {
      if (batch.length === 0 && skips.length === 0) return;
      const stored =
        source.stores === "epss-scores"
          ? await storeEpssScores(
              db,
              batch.map((r) => epssScoreSchema.parse(r.payload)),
            )
          : source.stores === "weakness-catalog"
            ? await storeWeaknessCatalog(
                db,
                batch.map((r) => weaknessCatalogEntrySchema.parse(r.payload)),
              )
            : await storeSourceRecords(db, source.id, batch, clock.now());
      progress.records = addCounts(progress.records, stored);
      batch = [];
      await recordSourceSkips(db, source.id, skips, clock.now());
      skips = [];
      await keepLease(true);
      logProgress();
    };
    // A threat dataset is read whole or not at all (a 304): what a whole read left out was removed upstream.
    const seen = source.builds === "threat-profiles" ? new Set<string>() : undefined;
    let leftOutUnknown = false;
    const recordSkip = (skip: SourceSkip) => {
      // Unreadable is not removed. Without its ID, nothing can be told from a removed record.
      if (!isValidSourceSkip(skip) || skip.key === "unknown") leftOutUnknown = true;
      else seen?.add(skip.key);
      // Checked like a record: only a short ID and reason, never upstream text.
      if (!isValidSourceSkip(skip)) {
        log.warn(`${source.id}: left out a skip it could not record`, { sourceId: source.id });
        return;
      }
      skips.push(skip);
    };

    const generator = source.sync({
      cursor: state.cursor,
      readIdentifiers: () => readCatalogIdentifiers(db),
      watchAll,
      request,
      hasKey: key !== null,
      now: clock.now(),
      note: (message) => log.info(`${source.id}: ${message}`, { sourceId: source.id }),
      recordSkip,
    });
    let newCursor: SyncCursor | undefined;
    try {
      for (;;) {
        const next: IteratorResult<SourceRecordDraft, SyncCursor | undefined> =
          await generator.next();
        if (next.done === true) {
          newCursor = next.value;
          break;
        }
        if (signal?.aborted === true) throw new SyncCancelledError(source.id);
        const payloadJson = checkSourceRecordDraft(next.value, source.id);
        seen?.add(next.value.externalId);
        batch.push({
          externalId: next.value.externalId,
          payload: next.value.payload,
          payloadJson,
          modifiedAt: next.value.modifiedAt,
        });
        if (batch.length + skips.length >= batchSize) await flush();
      }
    } catch (error) {
      // Let the adapter run its own cleanup; its error is not the one that matters.
      await generator.return(undefined).catch(() => {});
      // Keep the records that were fetched and checked before the failure.
      await flush().catch(() => {});
      throw error;
    }
    await flush();
    // A feed's items are also Bulletins of the Product that lists it.
    if (source.route === "feed") await storeBulletinsFromFeedRecords(db, source.id);
    // Also after a 304, so a newly added Identifier gets its stored data.
    if (source.builds === "lifecycles") {
      for (const name of await storeLifecyclesFromRecords(db, source.id)) {
        log.warn(`${source.id}: no product named "${name}", check that Identifier in the Catalog`, {
          sourceId: source.id,
        });
      }
    }
    // ATT&CK and MISP profiles are rebuilt together, so links between them survive either Sync.
    if (source.builds === "threat-profiles") {
      if (seen !== undefined && seen.size > 0 && !leftOutUnknown) {
        const removed = await deleteUnseenSourceRecords(db, source.id, seen);
        if (removed > 0)
          log.info(`${source.id}: removed ${removed} record(s) no longer in the dataset`);
      }
      const built = await rebuildThreatProfiles(db);
      log.info(`${source.id}: ${built.profiles} threat profiles, ${built.relations} relations`, {
        sourceId: source.id,
      });
      if (built.unreadable > 0)
        log.warn(`${source.id}: ${built.unreadable} stored record(s) did not read`, {
          sourceId: source.id,
        });
    }

    const saved = await recordSyncSuccess(db, {
      sourceId: source.id,
      token,
      cursor: newCursor === undefined ? state.cursor : newCursor,
      validators: session.validators(),
      now: clock.now(),
    });
    if (!saved) throw new SyncLeaseLostError(source.id);
  }

  async function runSource(source: Source, options: RunSourceOptions = {}): Promise<SyncOutcome> {
    const { db, clock } = deps;
    checkSourceDefinition(source);
    if (options.signal?.aborted === true) return { sourceId: source.id, result: "not-started" };
    await registerSource(db, source);
    const key = deps.keys.get(source.id) ?? null;
    if (source.key === "required" && key === null) {
      await recordSyncNeedsKey(db, source.id, clock.now());
      log.warn(`${source.id}: skipped, needs an API key`, { sourceId: source.id });
      return { sourceId: source.id, result: "needs-key" };
    }

    const token = crypto.randomUUID();
    if (!(await acquireSyncLease(db, source.id, token, clock.now(), settings.leaseMs))) {
      log.info(`${source.id}: skipped, another Sync of this Source is running`, {
        sourceId: source.id,
      });
      return { sourceId: source.id, result: "already-running" };
    }

    const progress: { records: StoredRecordCounts; session?: ConditionalFetchSession } = {
      records: NO_RECORDS,
    };
    const startedAt = clock.now().getTime();
    const durationMs = () => clock.now().getTime() - startedAt;
    log.info(`${source.id}: started`, { sourceId: source.id });
    try {
      await syncWithLease(source, key, token, progress, options.signal);
      const requests = progress.session?.requestCount() ?? 0;
      const r = progress.records;
      log.info(
        `${source.id}: ok, ${r.inserted} new, ${r.updated} changed, ${r.unchanged} unchanged ` +
          `(${requests} requests)`,
        { sourceId: source.id, ...r, requests, durationMs: durationMs() },
      );
      return { sourceId: source.id, result: "succeeded", records: progress.records, requests };
    } catch (error) {
      const message =
        error instanceof SyncStoppedError ? error.message : summarizeSyncError(error, [key]);
      try {
        await recordSyncFailure(db, {
          sourceId: source.id,
          token,
          error: message,
          now: clock.now(),
        });
      } catch (recordError) {
        log.error(`${source.id}: could not record the failure`, {
          sourceId: source.id,
          error: { name: (recordError as Error).name },
        });
      }
      // The summary only, never the raw error: it could quote upstream text or a key.
      const failed = { sourceId: source.id, cause: message, durationMs: durationMs() };
      if (error instanceof SyncStoppedError) log.warn(`${source.id}: stopped, ${message}`, failed);
      else log.error(`${source.id}: failed, ${message}`, failed);
      return {
        sourceId: source.id,
        result: "failed",
        error: message,
        records: progress.records,
        requests: progress.session?.requestCount() ?? 0,
      };
    }
  }

  async function runSourceCatchingAll(
    source: Source,
    options: RunSourceOptions,
  ): Promise<SyncOutcome> {
    try {
      return await runSource(source, options);
    } catch (error) {
      // A broken definition or a database fault before the Sync started.
      const message = summarizeSyncError(error, [deps.keys.get(source.id) ?? null]);
      log.error(`${source.id}: failed before it started, ${message}`, {
        sourceId: source.id,
        cause: message,
      });
      return {
        sourceId: source.id,
        result: "failed",
        error: message,
        records: NO_RECORDS,
        requests: 0,
      };
    }
  }

  return {
    runSource,
    async runSources(sources, options = {}) {
      const outcomes: SyncOutcome[] = new Array(sources.length);
      const lanes = groupBySharedHost(sources);
      let next = 0;
      const worker = async () => {
        for (let lane = lanes[next++]; lane !== undefined; lane = lanes[next++]) {
          for (const i of lane)
            outcomes[i] = await runSourceCatchingAll(sources[i] as Source, options);
        }
      };
      const workers = Math.max(1, Math.min(settings.concurrency, lanes.length));
      await Promise.all(Array.from({ length: workers }, worker));
      return outcomes;
    },
  };
}

/**
 * Splits Sources into lanes, as indexes in input order: two Sources that share
 * a host, directly or through a third, are in one lane and run one after another.
 */
export function groupBySharedHost(sources: readonly Source[]): number[][] {
  const laneOfHost = new Map<string, number[]>();
  const lanes: number[][] = [];
  sources.forEach((source, i) => {
    // Every lane this Source touches merges into the first of them.
    const touched = [...new Set(source.allowedHosts.map((h) => laneOfHost.get(h)))].filter(
      (l) => l !== undefined,
    );
    let lane = touched[0];
    if (lane === undefined) {
      lane = [];
      lanes.push(lane);
    }
    for (const other of touched.slice(1)) {
      lane.push(...other);
      lanes.splice(lanes.indexOf(other), 1);
      for (const [host, l] of laneOfHost) if (l === other) laneOfHost.set(host, lane);
    }
    lane.push(i);
    for (const host of source.allowedHosts) laneOfHost.set(host, lane);
  });
  for (const lane of lanes) lane.sort((a, b) => a - b);
  return lanes;
}
