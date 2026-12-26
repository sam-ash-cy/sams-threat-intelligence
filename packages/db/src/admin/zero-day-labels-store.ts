import { ADMIN_QUEUE_MAX } from "@sti/core";
import { asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../open-db.ts";
import { advisories, aliases, zeroDayLabels } from "../schema.ts";
import { recordAdminAudit } from "./admin-audit-store.ts";

/**
 * The Admin's zero-day labels: set by hand, only with a proof link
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

/** The most zero-day labels the Admin page loads: it pages them in the browser. */
export const ZERO_DAY_LABELS_MAX = ADMIN_QUEUE_MAX;

/**
 * The labels (at most `ZERO_DAY_LABELS_MAX`), by display ID, with `shownOn`: the display ID of the Advisory
 * it is shown on now, found by display ID or Alias (a rebuild can give a
 * GHSA-only Advisory its CVE as display ID), or null when no Advisory has it.
 */
export async function readZeroDayLabels(
  db: Database,
): Promise<(ZeroDayLabel & { labelledAt: Date; shownOn: string | null })[]> {
  const viaAlias = alias(advisories, "via_alias");
  const rows = await db
    .select({
      advisoryDisplayId: zeroDayLabels.advisoryDisplayId,
      proofUrl: zeroDayLabels.proofUrl,
      statedBy: zeroDayLabels.statedBy,
      statedOn: zeroDayLabels.statedOn,
      labelledAt: zeroDayLabels.labelledAt,
      direct: advisories.displayId,
      aliased: viaAlias.displayId,
    })
    .from(zeroDayLabels)
    .leftJoin(advisories, eq(advisories.displayId, zeroDayLabels.advisoryDisplayId))
    .leftJoin(aliases, eq(aliases.alias, zeroDayLabels.advisoryDisplayId))
    .leftJoin(viaAlias, eq(viaAlias.id, aliases.advisoryId))
    .orderBy(asc(zeroDayLabels.advisoryDisplayId))
    .limit(ZERO_DAY_LABELS_MAX);
  return rows.map(({ direct, aliased, ...label }) => ({ ...label, shownOn: direct ?? aliased }));
}

/** The label of an Advisory known by these IDs (its display ID first, then its Aliases), or null. */
export async function readZeroDayLabel(
  db: Database,
  ids: readonly string[],
): Promise<ZeroDayLabel | null> {
  if (ids.length === 0) return null;
  const rows = await db
    .select({
      advisoryDisplayId: zeroDayLabels.advisoryDisplayId,
      proofUrl: zeroDayLabels.proofUrl,
      statedBy: zeroDayLabels.statedBy,
      statedOn: zeroDayLabels.statedOn,
    })
    .from(zeroDayLabels)
    .where(inArray(zeroDayLabels.advisoryDisplayId, [...ids]));
  return ids.map((id) => rows.find((r) => r.advisoryDisplayId === id)).find(Boolean) ?? null;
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
    const before = await readZeroDayLabel(tx, [label.advisoryDisplayId]);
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
