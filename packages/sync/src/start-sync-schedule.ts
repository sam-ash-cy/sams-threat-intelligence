import {
  cveListSource,
  githubAdvisoriesSource,
  type Logger,
  nvdSource,
  osvSource,
  type Source,
  silentLogger,
  wordfenceSource,
} from "@sti/core";
import type { SyncOutcome } from "./create-sync-runner.ts";

/**
 * The in-process schedule the server starts: each Source runs on
 * its own timer, every `syncIntervalMinutes` (or the default), and the next
 * run is timed from the end of the last, so a slow Source never piles up runs.
 * A Source whose time has come waits for its turn: at most four run together, never
 * two small ones on the same host, and bulk exports never take every place. NVD and
 * GitHub Advisories run beside them: they mostly wait on their own request limit.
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
/** Sources that run together, at most, besides the paced ones. */
const MAX_RUNNING = 4;
/** A first Sync of these can take hours, nearly all of it waiting on their request limit. */
const PACED_SOURCE_IDS: ReadonlySet<string> = new Set([nvdSource.id, githubAdvisoriesSource.id]);
/** These write very many records, so they may hold only two of the four places. */
const BULK_EXPORT_IDS: ReadonlySet<string> = new Set([
  cveListSource.id,
  osvSource.id,
  wordfenceSource.id,
]);
const MAX_RUNNING_EXPORTS = 2;

/** Two small Sources on one host. A long bulk Sync does not hold up the others on GitHub's hosts. */
const shareAHost = (a: Source, b: Source) =>
  !BULK_EXPORT_IDS.has(a.id) &&
  !BULK_EXPORT_IDS.has(b.id) &&
  a.allowedHosts.some((host) => b.allowedHosts.includes(host));

const realTimers: ScheduleTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function startSyncSchedule(options: SyncScheduleOptions): SyncSchedule {
  const timers = options.timers ?? realTimers;
  const log = options.log ?? silentLogger;
  const handles = new Map<string, unknown>();
  const running = new Map<Source, Promise<unknown>>();
  let waiting: Source[] = [];
  let stopped = false;
  const stopping = new AbortController();

  const mayStart = (source: Source) => {
    if (PACED_SOURCE_IDS.has(source.id)) return true;
    const others = [...running.keys()].filter((other) => !PACED_SOURCE_IDS.has(other.id));
    return (
      others.length < MAX_RUNNING &&
      !others.some((other) => shareAHost(source, other)) &&
      (!BULK_EXPORT_IDS.has(source.id) ||
        others.filter((other) => BULK_EXPORT_IDS.has(other.id)).length < MAX_RUNNING_EXPORTS)
    );
  };

  /** Starts every waiting Source that may run now, longest waiting first. */
  const startWaiting = () => {
    waiting = waiting.filter((source) => {
      if (!mayStart(source)) return true;
      start(source);
      return false;
    });
  };

  const start = (source: Source) => {
    const run = options
      .runSource(source, { signal: stopping.signal })
      .catch((error: unknown) => {
        log.error(`${source.id}: scheduled Sync failed (${(error as Error).name})`, {
          sourceId: source.id,
          error: { name: (error as Error).name },
        });
      })
      .finally(() => {
        running.delete(source);
        schedule(source, intervalMs(source));
        startWaiting();
      });
    running.set(source, run);
  };

  const schedule = (source: Source, delayMs: number) => {
    if (stopped) return;
    const handle = timers.setTimeout(() => {
      handles.delete(source.id);
      waiting.push(source);
      startWaiting();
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
      waiting = [];
      // A Sync waiting out a Retry-After cannot be interrupted mid-wait, so
      // never hold shutdown longer than the timeout; its lease then expires.
      let timeout: unknown;
      await Promise.race([
        Promise.allSettled(running.values()),
        new Promise((resolve) => {
          timeout = timers.setTimeout(() => resolve(undefined), options.stopTimeoutMs ?? 5_000);
        }),
      ]);
      timers.clearTimeout(timeout);
    },
  };
}
