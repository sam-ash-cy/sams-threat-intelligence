import { desc, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { adminAudit } from "../schema.ts";

/**
 * The Admin audit log (ADR-0051): one row per Admin write. Callers pass only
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

/** The latest entries, newest first. */
export async function readAdminAudit(
  db: Database,
  limit = 100,
): Promise<(AdminAuditEntry & { id: number })[]> {
  return db
    .select({
      id: adminAudit.id,
      at: adminAudit.at,
      action: adminAudit.action,
      target: adminAudit.target,
      before: adminAudit.before,
      after: adminAudit.after,
    })
    .from(adminAudit)
    .orderBy(desc(adminAudit.at), desc(adminAudit.id))
    .limit(limit);
}

/** What `bun run db:test-restore` records when a restore test passes (ADR-0072). */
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
