import type { MatchDecision } from "@sti/core";
import { and, desc, eq, inArray } from "drizzle-orm";
import { lockRebuild } from "../advisories/mark-records-pending.ts";
import type { WantedMatch } from "../advisories/save-matches.ts";
import { splitIntoBatches } from "../catalog/load-catalog-into-db.ts";
import type { Database } from "../open-db.ts";
import { advisories, advisoryProducts, matchDecisions, products } from "../schema.ts";
import { recordAdminAudit } from "./admin-audit-store.ts";

/**
 * The review queue's possible Matches and the Admin's decisions on them
 * (ADR-0051). A decision is stored by display ID and slug in `match_decisions`,
 * applied to the stored Match at once, and applied again by every rebuild:
 * `rejected` drops the Match, `confirmed` keeps it at the name tier, which
 * takes it out of the queue and into the default lists.
 */

export interface PossibleMatch {
  readonly advisoryDisplayId: string;
  readonly advisoryTitle: string;
  readonly productSlug: string;
  readonly productName: string;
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
      matchedAt: advisoryProducts.matchedAt,
    })
    .from(advisoryProducts)
    .innerJoin(advisories, eq(advisories.id, advisoryProducts.advisoryId))
    .innerJoin(products, eq(products.id, advisoryProducts.productId))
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

/**
 * The matcher's side (ADR-0051): drops rejected possible Matches and lifts
 * confirmed ones to the name tier. Matches at other tiers are left alone.
 */
export async function applyMatchDecisions(
  db: Database,
  wanted: readonly WantedMatch[],
  displayIdOf: (advisoryId: number) => string | undefined,
): Promise<WantedMatch[]> {
  const displayIds = [
    ...new Set(wanted.filter((m) => m.tier === "possible").map((m) => displayIdOf(m.advisoryId))),
  ].filter((id) => id !== undefined);
  if (displayIds.length === 0) return [...wanted];

  const decided = new Map<string, MatchDecision>();
  for (const slice of splitIntoBatches(displayIds, 1_000)) {
    const rows = await db
      .select({
        advisoryDisplayId: matchDecisions.advisoryDisplayId,
        productId: products.id,
        decision: matchDecisions.decision,
      })
      .from(matchDecisions)
      .innerJoin(products, eq(products.slug, matchDecisions.productSlug))
      .where(inArray(matchDecisions.advisoryDisplayId, slice));
    for (const r of rows) decided.set(`${r.advisoryDisplayId} ${r.productId}`, r.decision);
  }
  return wanted.flatMap((m) => {
    if (m.tier !== "possible") return [m];
    const decision = decided.get(`${displayIdOf(m.advisoryId)} ${m.productId}`);
    if (decision === "rejected") return [];
    return decision === "confirmed" ? [{ ...m, tier: "name" as const }] : [m];
  });
}
