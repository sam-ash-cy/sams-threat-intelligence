import { eq, lte, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { rateLimits } from "../schema.ts";

/**
 * Fixed-window counters in Postgres, shared by every server instance (ADR-0055).
 * Times are epoch milliseconds from the caller's clock, so tests can move it.
 */

/**
 * Counts one hit on `key` and answers the count so far in its window, this hit
 * included, and when the window ends. A key whose window has ended starts again at 1.
 * One statement, so hits sent together each get their own count.
 */
export async function countRateLimitHit(
  db: Database,
  key: string,
  windowMs: number,
  now: number,
): Promise<{ count: number; windowEndsAt: number }> {
  const ended = sql`${rateLimits.windowEndsAt} <= ${now}`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowEndsAt: now + windowMs, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${ended} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        windowEndsAt: sql`CASE WHEN ${ended} THEN excluded.window_ends_at ELSE ${rateLimits.windowEndsAt} END`,
      },
    })
    .returning({ count: rateLimits.count, windowEndsAt: rateLimits.windowEndsAt });
  if (row === undefined) throw new Error("rate limit upsert returned no row");
  return row;
}

/** Undoes one hit, for an attempt that was refused or did not happen. */
export async function takeBackRateLimitHit(db: Database, key: string): Promise<void> {
  await db
    .update(rateLimits)
    .set({ count: sql`GREATEST(${rateLimits.count} - 1, 0)` })
    .where(eq(rateLimits.key, key));
}

export async function clearRateLimit(db: Database, key: string): Promise<void> {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}

/** Removes every counter whose window has ended, so the table only holds live ones. */
export async function deleteEndedRateLimits(db: Database, now: number): Promise<void> {
  await db.delete(rateLimits).where(lte(rateLimits.windowEndsAt, now));
}
