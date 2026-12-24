/**
 * Picks the documents one Sync reads from a provider's list of documents and
 * their update times (a CSAF ROLIE feed, MSRC's update list), oldest first.
 *
 * - Documents updated after `since` are new. At most `max` of them are taken,
 *   but a group sharing one update time is never split, so the next Sync can
 *   start from the last time taken without skipping anything.
 * - With `includeSince`, documents updated exactly at `since` are read again
 *   (and do not count towards `max`). For a provider that writes dates without
 *   a time, a document changed later the same day keeps the same time.
 *
 * Returns the picked documents and the newest update time among them, or
 * `since` when none were picked. `newest` is never later than `now`, so one
 * document with a future date (a typo, a skewed clock) cannot move the cursor
 * past every real update; such a document is read again each Sync.
 */
export function pickChangedBatch<T>(
  items: readonly T[],
  updatedOf: (item: T) => Date,
  since: Date,
  options: { readonly max: number; readonly includeSince: boolean; readonly now: Date },
): { readonly picked: T[]; readonly newest: Date } {
  const sorted = items
    .filter((item) => {
      const time = updatedOf(item).getTime();
      return time > since.getTime() || (options.includeSince && time === since.getTime());
    })
    .sort((a, b) => updatedOf(a).getTime() - updatedOf(b).getTime());
  const picked: T[] = [];
  let newCount = 0;
  let newest = since;
  for (const item of sorted) {
    const time = updatedOf(item);
    if (newCount >= options.max && time.getTime() !== newest.getTime()) break;
    picked.push(item);
    if (time.getTime() > since.getTime()) newCount += 1;
    newest = time;
  }
  if (newest.getTime() > options.now.getTime()) newest = options.now;
  return { picked, newest };
}
