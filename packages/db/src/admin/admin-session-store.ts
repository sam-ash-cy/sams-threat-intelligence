import { and, eq, gt, lte, or } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { adminSessions } from "../schema.ts";

/**
 * Storage for Admin sessions (ADR-0022). Callers pass the SHA-256 of the
 * cookie's session ID, never the ID itself, and the clock.
 */

export interface AdminSessionLimits {
  /** A session unused this long has ended. */
  readonly idleMs: number;
  /** A session this old has ended, however busy. */
  readonly maxAgeMs: number;
}

export async function saveAdminSession(
  db: Database,
  session: { idHash: string; csrfToken: string; now: Date },
): Promise<void> {
  await db.insert(adminSessions).values({
    idHash: session.idHash,
    csrfToken: session.csrfToken,
    createdAt: session.now,
    lastSeenAt: session.now,
  });
}

/**
 * The session's CSRF token when it is still live, marking it as just used;
 * null when there is none or it has ended (an ended one is deleted).
 */
export async function useLiveAdminSession(
  db: Database,
  idHash: string,
  now: Date,
  limits: AdminSessionLimits,
): Promise<{ csrfToken: string } | null> {
  const [live] = await db
    .update(adminSessions)
    .set({ lastSeenAt: now })
    .where(and(eq(adminSessions.idHash, idHash), isLive(now, limits)))
    .returning({ csrfToken: adminSessions.csrfToken });
  if (live !== undefined) return live;
  await deleteAdminSession(db, idHash);
  return null;
}

export async function deleteAdminSession(db: Database, idHash: string): Promise<void> {
  await db.delete(adminSessions).where(eq(adminSessions.idHash, idHash));
}

/** Removes every ended session, so the table only holds live ones and recent leftovers. */
export async function deleteEndedAdminSessions(
  db: Database,
  now: Date,
  limits: AdminSessionLimits,
): Promise<void> {
  await db
    .delete(adminSessions)
    .where(
      or(
        lte(adminSessions.lastSeenAt, new Date(now.getTime() - limits.idleMs)),
        lte(adminSessions.createdAt, new Date(now.getTime() - limits.maxAgeMs)),
      ),
    );
}

const isLive = (now: Date, limits: AdminSessionLimits) =>
  and(
    gt(adminSessions.lastSeenAt, new Date(now.getTime() - limits.idleMs)),
    gt(adminSessions.createdAt, new Date(now.getTime() - limits.maxAgeMs)),
  );
