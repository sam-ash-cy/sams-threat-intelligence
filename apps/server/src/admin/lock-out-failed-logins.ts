/**
 * The Admin login's lockout (ADR-0022): after `maxFailures` wrong passwords
 * from one client within `windowMs`, that client is refused until the window
 * ends. Keys are rate-limit keys (an IP, or an IPv6 /64), kept in memory only.
 *
 * shortcut: counts live in this process's memory, like the API rate limit;
 * move them to shared state before running more than one instance (ADR-0055).
 */

/** Most clients tracked at once, so a flood of addresses cannot exhaust memory. */
const MAX_TRACKED = 10_000;

export function lockOutFailedLogins({
  maxFailures = 5,
  windowMs = 15 * 60_000,
  now = Date.now,
}: {
  maxFailures?: number;
  windowMs?: number;
  now?: () => number;
} = {}) {
  // Map order is insertion order: re-inserting on each new window keeps the oldest first.
  const windows = new Map<string, { startedAt: number; failures: number }>();
  const current = (key: string) => {
    const window = windows.get(key);
    if (window === undefined || now() - window.startedAt >= windowMs) {
      windows.delete(key);
      return undefined;
    }
    return window;
  };
  return {
    /** Seconds until `key` may try again; 0 when it is not locked out. */
    secondsLocked(key: string): number {
      const window = current(key);
      if (window === undefined || window.failures < maxFailures) return 0;
      return Math.max(1, Math.ceil((window.startedAt + windowMs - now()) / 1000));
    },
    /** Counts one attempt; the caller clears the count when the password is right. */
    recordFailure(key: string): void {
      const window = current(key);
      if (window !== undefined) {
        window.failures += 1;
        return;
      }
      for (const oldest of windows.keys()) {
        if (windows.size < MAX_TRACKED) break;
        windows.delete(oldest);
      }
      windows.set(key, { startedAt: now(), failures: 1 });
    },
    clear(key: string): void {
      windows.delete(key);
    },
  };
}
