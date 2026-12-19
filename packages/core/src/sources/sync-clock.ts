/**
 * Time for the Sync runner, passed in so tests control it (ADR-0021): rate
 * limits, backoff and Retry-After waits all go through `sleep`.
 */
export interface SyncClock {
  now(): Date;
  sleep(ms: number): Promise<void>;
}

export const systemClock: SyncClock = {
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
