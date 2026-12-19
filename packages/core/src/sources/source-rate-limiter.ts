import type { SyncClock } from "./sync-clock.ts";

/**
 * Keeps one Source within its rate limit (ADR-0008, ADR-0013): at most
 * `requests` in any `perSeconds` window. Callers wait their turn instead of
 * being refused. After a 429, `pauseUntil` holds every request back until the
 * time the Source asked for. One limiter per Source, shared by all its Syncs
 * in this process.
 */
export interface SourceRateLimiter {
  waitForTurn(): Promise<void>;
  pauseUntil(time: Date): void;
}

export function createSourceRateLimiter(
  limit: { readonly requests: number; readonly perSeconds: number },
  clock: SyncClock,
): SourceRateLimiter {
  const windowMs = limit.perSeconds * 1000;
  const sentAt: number[] = [];
  let pausedUntil = 0;
  let queue: Promise<void> = Promise.resolve();

  const takeTurn = async (): Promise<void> => {
    for (;;) {
      const now = clock.now().getTime();
      while (sentAt.length > 0 && (sentAt[0] ?? 0) <= now - windowMs) sentAt.shift();
      const windowFull = sentAt.length >= limit.requests;
      const wait = Math.max(pausedUntil - now, windowFull ? (sentAt[0] ?? 0) + windowMs - now : 0);
      if (wait <= 0) {
        sentAt.push(now);
        return;
      }
      await clock.sleep(wait);
    }
  };

  return {
    waitForTurn() {
      // One at a time, so waiting callers are served in order.
      const turn = queue.then(takeTurn);
      queue = turn.catch(() => {});
      return turn;
    },
    pauseUntil(time) {
      pausedUntil = Math.max(pausedUntil, time.getTime());
    },
  };
}
