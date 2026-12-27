/** How long past its time an old result may still be the answer while a new one is computed. */
export const STALE_MS = 5 * 60_000;

/**
 * Shares one computed result between identical requests for `ttlMs`, and
 * between requests that arrive while it is computing, so a costly read such
 * as a large Fix this first list runs at most once a minute per query, however
 * many clients ask.
 *
 * For `STALE_MS` after that, a request still gets the old result at once, and
 * the first one starts computing the new result behind it. So a list asked for
 * regularly is never slow, and an answer is never older than `ttlMs` plus
 * `STALE_MS`: that is the longest a Sync's news or an Admin's edit can wait here.
 * A `staleMs` of 0 turns that off, for a total shown with rows that are read afresh.
 */
export function shareRecentResults<T>(
  ttlMs: number,
  maxEntries: number,
  now: () => number = Date.now,
  staleMs = STALE_MS,
): (key: string, compute: () => Promise<T>) => Promise<T> {
  interface Entry {
    readonly at: number;
    readonly result: Promise<T>;
    computed: boolean;
    refreshing: boolean;
  }
  const entries = new Map<string, Entry>();

  const keep = (key: string, entry: Entry) => {
    entries.delete(key);
    // A Map lists its oldest entry first: drop those past their limit, and more if it is full.
    for (const [oldKey, old] of entries) {
      if (entries.size < maxEntries && now() - old.at < ttlMs + staleMs) break;
      entries.delete(oldKey);
    }
    entries.set(key, entry);
  };

  const refresh = (key: string, old: Entry, compute: () => Promise<T>) => {
    old.refreshing = true;
    const at = now();
    compute().then(
      (value) => {
        if (entries.get(key) !== old) return;
        keep(key, { at, result: Promise.resolve(value), computed: true, refreshing: false });
      },
      // The old result stays until its limit, and the next request tries again.
      () => {
        old.refreshing = false;
      },
    );
  };

  return (key, compute) => {
    const hit = entries.get(key);
    const age = hit === undefined ? Number.POSITIVE_INFINITY : now() - hit.at;
    if (hit !== undefined && age < ttlMs) return hit.result;
    if (hit?.computed && age < ttlMs + staleMs) {
      if (!hit.refreshing) refresh(key, hit, compute);
      return hit.result;
    }
    const entry: Entry = { at: now(), result: compute(), computed: false, refreshing: false };
    keep(key, entry);
    entry.result.then(
      () => {
        entry.computed = true;
      },
      // A failure is not shared: the next request tries again. Only this entry
      // goes: a slow failure must not drop a newer result stored under the same key.
      () => {
        if (entries.get(key) === entry) entries.delete(key);
      },
    );
    return entry.result;
  };
}
