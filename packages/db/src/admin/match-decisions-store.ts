import type { MatchDecision } from "@sti/core";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { lockRebuild } from "../advisories/mark-records-pending.ts";
import type { Database } from "../open-db.ts";
import {
  advisories,
  advisoryProducts,
  aliases,
  identifiers,
  matchDecisions,
  products,
  sourceRecords,
} from "../schema.ts";
import { recordAdminAudit } from "./admin-audit-store.ts";

/**
 * The review queue's possible Matches and the Admin's decisions on them.
 * A decision is stored by display ID and slug in `match_decisions`,
 * applied to the stored Match at once, and applied again by every rebuild:
 * `rejected` drops the Match, `confirmed` keeps it at the name tier, which
 * takes it out of the queue and into the default lists.
 */

export interface PossibleMatch {
  readonly advisoryDisplayId: string;
  readonly advisoryTitle: string;
  readonly productSlug: string;
  readonly productName: string;
  /** The keyword that made it possible, as stored (normalised); null if that Identifier is gone. */
  readonly matchedKeyword: string | null;
  readonly matchedAt: Date;
}

/** Possible Matches waiting for the Admin, newest first. */
export async function readPossibleMatches(db: Database, limit = 200): Promise<PossibleMatch[]> {
  return db
    .select({
      advisoryDisplayId: advisories.displayId,
      advisoryTitle: advisories.title,
      productSlug: products.slug,
      productName: products.name,
      matchedKeyword: identifiers.value,
      matchedAt: advisoryProducts.matchedAt,
    })
    .from(advisoryProducts)
    .innerJoin(advisories, eq(advisories.id, advisoryProducts.advisoryId))
    .innerJoin(products, eq(products.id, advisoryProducts.productId))
    .leftJoin(identifiers, eq(identifiers.id, advisoryProducts.identifierId))
    .where(eq(advisoryProducts.tier, "possible"))
    .orderBy(desc(advisoryProducts.matchedAt), advisories.displayId, products.slug)
    .limit(limit);
}

/**
 * Confirms or rejects one possible Match, with its audit entry, in one
 * transaction under the rebuild lock. Returns false, changing nothing, when there is no such
 * possible Match (already decided, or gone after a rebuild).
 */
export async function decidePossibleMatch(
  db: Database,
  input: {
    readonly advisoryDisplayId: string;
    readonly productSlug: string;
    readonly decision: MatchDecision;
    readonly now: Date;
  },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // A rebuild batch reads the decisions, then writes Matches: never decide in between.
    await lockRebuild(tx);
    const [match] = await tx
      .select({ advisoryId: advisoryProducts.advisoryId, productId: advisoryProducts.productId })
      .from(advisoryProducts)
      .innerJoin(advisories, eq(advisories.id, advisoryProducts.advisoryId))
      .innerJoin(products, eq(products.id, advisoryProducts.productId))
      .where(
        and(
          eq(advisories.displayId, input.advisoryDisplayId),
          eq(products.slug, input.productSlug),
          eq(advisoryProducts.tier, "possible"),
        ),
      );
    if (match === undefined) return false;

    const decision = {
      advisoryDisplayId: input.advisoryDisplayId,
      productSlug: input.productSlug,
      decision: input.decision,
      decidedAt: input.now,
    };
    await tx
      .insert(matchDecisions)
      .values(decision)
      .onConflictDoUpdate({
        target: [matchDecisions.advisoryDisplayId, matchDecisions.productSlug],
        set: { decision: input.decision, decidedAt: input.now },
      });
    const thisMatch = and(
      eq(advisoryProducts.advisoryId, match.advisoryId),
      eq(advisoryProducts.productId, match.productId),
    );
    if (input.decision === "rejected") await tx.delete(advisoryProducts).where(thisMatch);
    else await tx.update(advisoryProducts).set({ tier: "name" }).where(thisMatch);

    await recordAdminAudit(tx, {
      at: input.now,
      action: "match.decide",
      target: `${input.advisoryDisplayId} ${input.productSlug}`,
      before: { tier: "possible" },
      after: { decision: input.decision },
    });
    return true;
  });
}

/** The latest decisions, newest first, so the Admin can undo one. */
export async function readMatchDecisions(db: Database, limit = 100) {
  return db
    .select({
      advisoryDisplayId: matchDecisions.advisoryDisplayId,
      productSlug: matchDecisions.productSlug,
      decision: matchDecisions.decision,
      decidedAt: matchDecisions.decidedAt,
    })
    .from(matchDecisions)
    .orderBy(desc(matchDecisions.decidedAt), matchDecisions.advisoryDisplayId)
    .limit(limit);
}

/**
 * Undoes one decision, with its audit entry, under the rebuild lock: the
 * decision is forgotten and the Advisory's records are marked pending, so the
 * next rebuild matches it afresh and the Match is back at the tier the matcher
 * gives it, a possible one back in the queue.
 * Returns false, changing nothing, when there is no such decision.
 */
export async function undoMatchDecision(
  db: Database,
  input: { readonly advisoryDisplayId: string; readonly productSlug: string; readonly now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await lockRebuild(tx);
    const [advisory] = await tx
      .select({ id: aliases.advisoryId })
      .from(aliases)
      .where(eq(aliases.alias, input.advisoryDisplayId));
    // Every decision under any of its IDs, or an older one would count again.
    const itsIds = tx
      .select({ id: aliases.alias })
      .from(aliases)
      .where(eq(aliases.advisoryId, advisory?.id ?? -1));
    const undone = await tx
      .delete(matchDecisions)
      .where(
        and(
          or(
            eq(matchDecisions.advisoryDisplayId, input.advisoryDisplayId),
            inArray(matchDecisions.advisoryDisplayId, itsIds),
          ),
          eq(matchDecisions.productSlug, input.productSlug),
        ),
      )
      .returning({
        advisoryDisplayId: matchDecisions.advisoryDisplayId,
        decision: matchDecisions.decision,
        decidedAt: matchDecisions.decidedAt,
      });
    // The newest is the one that was in force.
    const [inForce, ...older] = undone.sort(
      (a, b) => b.decidedAt.getTime() - a.decidedAt.getTime(),
    );
    if (inForce === undefined) return false;

    // Only the matcher knows the Match's tier without the decision, so the next
    // rebuild matches this Advisory again instead of guessing it here.
    if (advisory !== undefined) {
      await tx
        .update(sourceRecords)
        .set({ mergePending: true })
        .where(eq(sourceRecords.advisoryId, advisory.id));
    }

    await recordAdminAudit(tx, {
      at: input.now,
      action: "match.undo",
      target: `${input.advisoryDisplayId} ${input.productSlug}`,
      before: {
        decision: inForce.decision,
        ...(older.length > 0 && {
          older: older.map((d) => ({ id: d.advisoryDisplayId, decision: d.decision })),
        }),
      },
      after: null,
    });
    return true;
  });
}
