import { type Logger, type Source, silentLogger } from "@sti/core";
import type { SyncOutcome } from "./create-sync-runner.ts";

/**
 * The in-process schedule the server starts: each Source runs on
 * its own timer, every `syncIntervalMinutes` (or the default), and the next
 * run is timed from the end of the last, so a slow Source never piles up runs.
 * Pages never trigger a fetch. The runner's lease still guards against a
 * second server, or `bun run sync`, syncing the same Source at once. That
 * needs Postgres: a PGlite folder opens in one process only, and a second
 * process is refused (`claimPgliteDataDir`).
 */

export interface ScheduleTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface SyncScheduleOptions {
  readonly sources: readonly Source[];
  readonly runSource: (source: Source, options: { signal: AbortSignal }) => Promise<SyncOutcome>;
  readonly defaultIntervalMinutes: number;
  /** Wait before the first Source's first run, so the server starts answering first. */
  readonly firstRunDelayMs?: number;
  readonly timers?: ScheduleTimers;
  readonly log?: Logger;
  /** How long `stop()` waits for a Sync in progress. Default 5 s, inside Docker's 10 s grace. */
  readonly stopTimeoutMs?: number;
}

export interface SyncSchedule {
  /**
   * Stops the timers, asks any Sync in progress to stop at its next request or
   * record, and waits for it, at most `stopTimeoutMs`.
   */
  stop(): Promise<void>;
}

const MAX_TIMER_MS = 2 ** 31 - 1;
/** First runs start this far apart: hundreds of feeds at once would swamp the database. */
const FIRST_RUN_GAP_MS = 250;

const realTimers: ScheduleTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function startSyncSchedule(options: SyncScheduleOptions): SyncSchedule {
  const timers = options.timers ?? realTimers;
  const log = options.log ?? silentLogger;
  const handles = new Map<string, unknown>();
  const running = new Set<Promise<unknown>>();
  let stopped = false;
  const stopping = new AbortController();

  const schedule = (source: Source, delayMs: number) => {
    if (stopped) return;
    const handle = timers.setTimeout(() => {
      handles.delete(source.id);
      const run = options
        .runSource(source, { signal: stopping.signal })
        .catch((error: unknown) => {
          log.error(`${source.id}: scheduled Sync failed (${(error as Error).name})`, {
            sourceId: source.id,
            error: { name: (error as Error).name },
          });
        })
        .finally(() => {
          running.delete(run);
          schedule(source, intervalMs(source));
        });
      running.add(run);
    }, delayMs);
    handles.set(source.id, handle);
  };

  // setTimeout fires at once for delays past 2^31-1 ms (about 24.8 days), so
  // never pass one, even if a caller skipped checkSourceDefinition.
  const intervalMs = (source: Source) =>
    Math.min((source.syncIntervalMinutes ?? options.defaultIntervalMinutes) * 60_000, MAX_TIMER_MS);

  options.sources.forEach((source, i) => {
    schedule(source, (options.firstRunDelayMs ?? 10_000) + i * FIRST_RUN_GAP_MS);
  });
  if (options.sources.length > 0) {
    log.info(`Sync schedule started for ${options.sources.length} Source(s)`);
  }

  return {
    async stop() {
      stopped = true;
      stopping.abort();
      for (const handle of handles.values()) timers.clearTimeout(handle);
      handles.clear();
      // A Sync waiting out a Retry-After cannot be interrupted mid-wait, so
      // never hold shutdown longer than the timeout; its lease then expires.
      let timeout: unknown;
      await Promise.race([
        Promise.allSettled([...running]),
        new Promise((resolve) => {
          timeout = timers.setTimeout(() => resolve(undefined), options.stopTimeoutMs ?? 5_000);
        }),
      ]);
      timers.clearTimeout(timeout);
    },
  };
}
