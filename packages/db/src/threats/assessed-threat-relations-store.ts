import { ADMIN_QUEUE_MAX, type ThreatProfileLink, type ThreatProfileRef } from "@sti/core";
import { aliasedTable, and, asc, eq, sql } from "drizzle-orm";
import { recordAdminAudit } from "../admin/admin-audit-store.ts";
import type { Database } from "../open-db.ts";
import { threatProfiles, threatRelations } from "../schema.ts";
import { THREAT_REBUILD_LOCK_KEY } from "./rebuild-threat-profiles.ts";

/**
 * The Admin's `assessed` threat relations: our own curated
 * statements, each with a reason, kept in `threat_relations` beside the
 * Sources' `reported` ones and never touched by a rebuild. One is filed under
 * its `from` profile's Source. Every write records an `admin_audit` row in
 * the same transaction, under the rebuild lock so a rebuild never runs between.
 */

export interface AssessedRelationKey {
  readonly from: ThreatProfileRef;
  readonly to: ThreatProfileRef;
  readonly type: string;
}

export interface AssessedRelation {
  readonly from: ThreatProfileLink;
  readonly to: ThreatProfileLink;
  readonly type: string;
  readonly reason: string;
}

const refText = (r: ThreatProfileRef) => `${r.sourceId}/${r.externalId}`;
const auditTarget = (k: AssessedRelationKey) => `${refText(k.from)} ${k.type} ${refText(k.to)}`;

/** The most assessed relations the Admin page loads: it pages them in the browser. */
export const ASSESSED_RELATIONS_MAX = ADMIN_QUEUE_MAX;

/** The assessed relations, by the `from` profile's name, at most `ASSESSED_RELATIONS_MAX`. */
export async function readAssessedRelations(db: Database): Promise<AssessedRelation[]> {
  const from = aliasedTable(threatProfiles, "from_profile");
  const to = aliasedTable(threatProfiles, "to_profile");
  const link = (p: typeof from) => ({
    kind: p.kind,
    sourceId: p.sourceId,
    externalId: p.externalId,
    name: p.name,
  });
  const rows = await db
    .select({
      from: link(from),
      to: link(to),
      type: threatRelations.type,
      reason: threatRelations.reason,
    })
    .from(threatRelations)
    .innerJoin(from, eq(from.id, threatRelations.fromId))
    .innerJoin(to, eq(to.id, threatRelations.toId))
    .where(eq(threatRelations.claim, "assessed"))
    .orderBy(asc(from.name), asc(threatRelations.type), asc(to.name))
    .limit(ASSESSED_RELATIONS_MAX);
  return rows.map((r) => ({ ...r, reason: r.reason ?? "" }));
}

/**
 * Adds an assessed relation, or rewords its reason. Returns false, changing
 * nothing, when either profile does not exist.
 */
export async function saveAssessedRelation(
  db: Database,
  input: AssessedRelationKey & { readonly reason: string; readonly now: Date },
): Promise<boolean> {
  return changeAssessedRelation(db, input, async (tx, ids, before) => {
    await tx
      .insert(threatRelations)
      .values({
        fromId: ids.fromId,
        toId: ids.toId,
        type: input.type,
        sourceId: input.from.sourceId,
        claim: "assessed",
        reason: input.reason,
      })
      .onConflictDoUpdate({
        target: [
          threatRelations.fromId,
          threatRelations.toId,
          threatRelations.type,
          threatRelations.sourceId,
          threatRelations.claim,
        ],
        set: { reason: input.reason },
      });
    await recordAdminAudit(tx, {
      at: input.now,
      action: "threat-relation.assess",
      target: auditTarget(input),
      before: before === undefined ? null : { reason: before.reason },
      after: { reason: input.reason },
    });
    return true;
  });
}

/** Removes an assessed relation. Returns false when there is none. */
export async function removeAssessedRelation(
  db: Database,
  input: AssessedRelationKey & { readonly now: Date },
): Promise<boolean> {
  return changeAssessedRelation(db, input, async (tx, ids, before) => {
    if (before === undefined) return false;
    await tx
      .delete(threatRelations)
      .where(
        and(
          eq(threatRelations.fromId, ids.fromId),
          eq(threatRelations.toId, ids.toId),
          eq(threatRelations.type, input.type),
          eq(threatRelations.claim, "assessed"),
        ),
      );
    await recordAdminAudit(tx, {
      at: input.now,
      action: "threat-relation.remove",
      target: auditTarget(input),
      before: { reason: before.reason },
      after: null,
    });
    return true;
  });
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** The row IDs of a profile by its Source and that Source's ID, or null for an unknown one. */
export async function threatProfileIdOf(
  tx: Database | Tx,
  ref: ThreatProfileRef,
): Promise<number | null> {
  const [row] = await tx
    .select({ id: threatProfiles.id })
    .from(threatProfiles)
    .where(
      and(eq(threatProfiles.sourceId, ref.sourceId), eq(threatProfiles.externalId, ref.externalId)),
    );
  return row?.id ?? null;
}

/** Runs `change` under the rebuild lock with both profiles' row IDs and the relation as it is now. */
async function changeAssessedRelation(
  db: Database,
  key: AssessedRelationKey,
  change: (
    tx: Tx,
    ids: { fromId: number; toId: number },
    before: { reason: string | null } | undefined,
  ) => Promise<boolean>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${THREAT_REBUILD_LOCK_KEY})`);
    const ids = await profileIds(tx, key);
    return ids !== null && change(tx, ids, await assessedRow(tx, ids, key.type));
  });
}

async function profileIds(tx: Tx, key: AssessedRelationKey) {
  const fromId = await threatProfileIdOf(tx, key.from);
  const toId = await threatProfileIdOf(tx, key.to);
  return fromId === null || toId === null ? null : { fromId, toId };
}

async function assessedRow(tx: Tx, ids: { fromId: number; toId: number }, type: string) {
  const [row] = await tx
    .select({ reason: threatRelations.reason })
    .from(threatRelations)
    .where(
      and(
        eq(threatRelations.fromId, ids.fromId),
        eq(threatRelations.toId, ids.toId),
        eq(threatRelations.type, type),
        eq(threatRelations.claim, "assessed"),
      ),
    );
  return row;
}
