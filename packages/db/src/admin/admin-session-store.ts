import { and, eq, gt, lte, or } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { adminSessions } from "../schema.ts";
import { deleteOldAdminSignIns, recordAdminSignIn, sessionRefOf } from "./admin-sign-in-store.ts";

/**
 * Storage for Admin sessions. Callers pass the SHA-256 of the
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
 * "ended" when it has just ended (it is deleted), null when there is none.
 */
export async function useLiveAdminSession(
  db: Database,
  idHash: string,
  now: Date,
  limits: AdminSessionLimits,
): Promise<{ csrfToken: string } | "ended" | null> {
  const [live] = await db
    .update(adminSessions)
    .set({ lastSeenAt: now })
    .where(and(eq(adminSessions.idHash, idHash), isLive(now, limits)))
    .returning({ csrfToken: adminSessions.csrfToken });
  if (live !== undefined) return live;
  return (await deleteAdminSession(db, idHash)) ? "ended" : null;
}

/** True when there was such a session. */
export async function deleteAdminSession(db: Database, idHash: string): Promise<boolean> {
  const deleted = await db
    .delete(adminSessions)
    .where(eq(adminSessions.idHash, idHash))
    .returning({ idHash: adminSessions.idHash });
  return deleted.length > 0;
}

/**
 * Removes every ended session, so the table only holds live ones and recent leftovers,
 * with a "session-ended" row in the sign-in log for each; and sign-in rows past their time.
 */
export async function deleteEndedAdminSessions(
  db: Database,
  now: Date,
  limits: AdminSessionLimits,
): Promise<void> {
  const ended = await db
    .delete(adminSessions)
    .where(
      or(
        lte(adminSessions.lastSeenAt, new Date(now.getTime() - limits.idleMs)),
        lte(adminSessions.createdAt, new Date(now.getTime() - limits.maxAgeMs)),
      ),
    )
    .returning({ idHash: adminSessions.idHash });
  for (const { idHash } of ended) {
    await recordAdminSignIn(db, {
      at: now,
      event: "session-ended",
      ip: null,
      userAgent: null,
      acceptLanguage: null,
      country: null,
      cfRay: null,
      method: null,
      path: null,
      sessionRef: sessionRefOf(idHash),
      failureCount: null,
    });
  }
  await deleteOldAdminSignIns(db, now);
}

const isLive = (now: Date, limits: AdminSessionLimits) =>
  and(
    gt(adminSessions.lastSeenAt, new Date(now.getTime() - limits.idleMs)),
    gt(adminSessions.createdAt, new Date(now.getTime() - limits.maxAgeMs)),
  );
