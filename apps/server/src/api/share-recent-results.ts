/**
 * Shares one computed result between identical requests for `ttlMs`, and
 * between requests that arrive while it is computing, so a costly read such
 * as a large Fix this first list runs at most once a minute per query, however
 * many clients ask (roadmap 8d). The data changes only at a Sync, which the
 * API's Cache-Control already allows a minute for.
 */
export function shareRecentResults<T>(
  ttlMs: number,
  maxEntries: number,
  now: () => number = Date.now,
): (key: string, compute: () => Promise<T>) => Promise<T> {
  const entries = new Map<string, { at: number; result: Promise<T> }>();
  return (key, compute) => {
    const hit = entries.get(key);
    if (hit !== undefined && now() - hit.at < ttlMs) return hit.result;
    // shortcut: drops every entry when full rather than the oldest; use an LRU if keys churn.
    if (entries.size >= maxEntries) entries.clear();
    const result = compute();
    entries.set(key, { at: now(), result });
    // A failure is not shared: the next request tries again. Only this entry
    // goes: a slow failure must not drop a newer result stored under the same key.
    result.catch(() => {
      if (entries.get(key)?.result === result) entries.delete(key);
    });
    return result;
  };
}
