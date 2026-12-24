import { asc, eq } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { advisories, zeroDayLabels } from "../schema.ts";
import { recordAdminAudit } from "./admin-audit-store.ts";

/**
 * The Admin's zero-day labels (ADR-0047): set by hand, only with a proof link
 * to a vendor or CISA statement, kept by display ID across rebuilds, and shown
 * on the Advisory page as "Exploited before a fix (who, date)". Each set or
 * removal is one `admin_audit` row.
 */

export interface ZeroDayLabel {
  readonly advisoryDisplayId: string;
  readonly proofUrl: string;
  readonly statedBy: string;
  /** `YYYY-MM-DD`. */
  readonly statedOn: string;
}

/** Every label, by display ID. */
export async function readZeroDayLabels(
  db: Database,
): Promise<(ZeroDayLabel & { labelledAt: Date })[]> {
  return db
    .select({
      advisoryDisplayId: zeroDayLabels.advisoryDisplayId,
      proofUrl: zeroDayLabels.proofUrl,
      statedBy: zeroDayLabels.statedBy,
      statedOn: zeroDayLabels.statedOn,
      labelledAt: zeroDayLabels.labelledAt,
    })
    .from(zeroDayLabels)
    .orderBy(asc(zeroDayLabels.advisoryDisplayId));
}

/** One Advisory's label, or null. */
export async function readZeroDayLabel(
  db: Database,
  advisoryDisplayId: string,
): Promise<ZeroDayLabel | null> {
  const [row] = await db
    .select({
      advisoryDisplayId: zeroDayLabels.advisoryDisplayId,
      proofUrl: zeroDayLabels.proofUrl,
      statedBy: zeroDayLabels.statedBy,
      statedOn: zeroDayLabels.statedOn,
    })
    .from(zeroDayLabels)
    .where(eq(zeroDayLabels.advisoryDisplayId, advisoryDisplayId));
  return row ?? null;
}

/**
 * Sets or replaces an Advisory's label, with its audit row. Returns false,
 * changing nothing, when no Advisory has that display ID.
 */
export async function setZeroDayLabel(
  db: Database,
  label: ZeroDayLabel,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [advisory] = await tx
      .select({ id: advisories.id })
      .from(advisories)
      .where(eq(advisories.displayId, label.advisoryDisplayId));
    if (advisory === undefined) return false;
    const before = await readZeroDayLabel(tx, label.advisoryDisplayId);
    const { advisoryDisplayId: _id, ...values } = label;
    await tx
      .insert(zeroDayLabels)
      .values({ ...label, labelledAt: now })
      .onConflictDoUpdate({
        target: zeroDayLabels.advisoryDisplayId,
        set: { ...values, labelledAt: now },
      });
    await recordAdminAudit(tx, {
      at: now,
      action: "zero-day.set",
      target: label.advisoryDisplayId,
      before,
      after: label,
    });
    return true;
  });
}

/** Removes an Advisory's label, with its audit row; false when it had none. */
export async function removeZeroDayLabel(
  db: Database,
  advisoryDisplayId: string,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(zeroDayLabels)
      .where(eq(zeroDayLabels.advisoryDisplayId, advisoryDisplayId))
      .returning({
        advisoryDisplayId: zeroDayLabels.advisoryDisplayId,
        proofUrl: zeroDayLabels.proofUrl,
        statedBy: zeroDayLabels.statedBy,
        statedOn: zeroDayLabels.statedOn,
      });
    if (removed === undefined) return false;
    await recordAdminAudit(tx, {
      at: now,
      action: "zero-day.remove",
      target: advisoryDisplayId,
      before: removed,
      after: null,
    });
    return true;
  });
}
