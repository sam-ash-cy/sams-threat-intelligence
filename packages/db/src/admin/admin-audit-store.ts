import { and, count, desc, eq, gte, ilike, lt } from "drizzle-orm";
import { escapeLike } from "../catalog/search-everything.ts";
import type { Database } from "../open-db.ts";
import { adminAudit } from "../schema.ts";

/**
 * The Admin audit log: one row per Admin write. Callers pass only
 * our own values (slugs, IDs, decisions, outcomes), never personal data, keys,
 * session IDs or upstream text.
 */

export interface AdminAuditEntry {
  readonly at: Date;
  readonly action: string;
  readonly target: string;
  readonly before: unknown;
  readonly after: unknown;
}

/** Records one Admin write; returns its row ID, to add an outcome known later. */
export async function recordAdminAudit(db: Database, entry: AdminAuditEntry): Promise<number> {
  const [row] = await db
    .insert(adminAudit)
    .values({ ...entry, before: entry.before ?? null, after: entry.after ?? null })
    .returning({ id: adminAudit.id });
  return (row as { id: number }).id;
}

/** Sets the `after` of an entry once its outcome is known, e.g. a Sync's result. */
export async function recordAdminAuditOutcome(
  db: Database,
  id: number,
  after: unknown,
): Promise<void> {
  await db.update(adminAudit).set({ after }).where(eq(adminAudit.id, id));
}

/** Which entries one page of the audit log shows; every filter is optional. */
export interface AdminAuditQuery {
  readonly limit: number;
  readonly offset?: number | undefined;
  /** Exactly this action, e.g. `catalog.save`. */
  readonly action?: string | undefined;
  /** Text the target contains, any case. */
  readonly target?: string | undefined;
  /** From this moment on, and before `to`. */
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
}

/** One page of the entries, newest first, and how many pass the filters. */
export async function readAdminAudit(
  db: Database,
  query: AdminAuditQuery,
): Promise<{ items: (AdminAuditEntry & { id: number })[]; total: number }> {
  const where = and(
    query.action === undefined ? undefined : eq(adminAudit.action, query.action),
    query.target === undefined
      ? undefined
      : ilike(adminAudit.target, `%${escapeLike(query.target)}%`),
    query.from === undefined ? undefined : gte(adminAudit.at, query.from),
    query.to === undefined ? undefined : lt(adminAudit.at, query.to),
  );
  const [items, [counted]] = await Promise.all([
    db
      .select({
        id: adminAudit.id,
        at: adminAudit.at,
        action: adminAudit.action,
        target: adminAudit.target,
        before: adminAudit.before,
        after: adminAudit.after,
      })
      .from(adminAudit)
      .where(where)
      .orderBy(desc(adminAudit.at), desc(adminAudit.id))
      .limit(query.limit)
      .offset(query.offset ?? 0),
    db.select({ n: count() }).from(adminAudit).where(where),
  ]);
  return { items, total: counted?.n ?? 0 };
}

/** What `bun run db:test-restore` records when a restore test passes. */
export const RESTORE_TEST_ACTION = "database.restore-test";

/** When a restore test last passed, or null if it never has. */
export async function readLastRestoreTestAt(db: Database): Promise<Date | null> {
  const [row] = await db
    .select({ at: adminAudit.at })
    .from(adminAudit)
    .where(eq(adminAudit.action, RESTORE_TEST_ACTION))
    .orderBy(desc(adminAudit.at))
    .limit(1);
  return row?.at ?? null;
}
