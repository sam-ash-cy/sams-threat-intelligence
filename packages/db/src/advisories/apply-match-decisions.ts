import type { MatchDecision } from "@sti/core";
import { asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { aliases, matchDecisions, products } from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";
import type { WantedMatch } from "./save-matches.ts";

/**
 * The matcher's side: drops rejected possible Matches and lifts
 * confirmed ones to the name tier. Matches at other tiers are left alone.
 * A decision is found through the Advisory's Aliases (its display ID is one), so it
 * holds when that ID changes, such as a GHSA that gains a CVE. The newest one counts.
 */
export async function applyMatchDecisions(
  db: Database,
  wanted: readonly WantedMatch[],
): Promise<WantedMatch[]> {
  const advisoryIds = [
    ...new Set(wanted.filter((m) => m.tier === "possible").map((m) => m.advisoryId)),
  ];
  const decided = new Map<string, MatchDecision>();
  for (const slice of splitIntoBatches(advisoryIds, 1_000)) {
    const rows = await db
      .select({
        advisoryId: aliases.advisoryId,
        productId: products.id,
        decision: matchDecisions.decision,
      })
      .from(matchDecisions)
      .innerJoin(aliases, eq(aliases.alias, matchDecisions.advisoryDisplayId))
      .innerJoin(products, eq(products.slug, matchDecisions.productSlug))
      .where(inArray(aliases.advisoryId, slice))
      .orderBy(asc(matchDecisions.decidedAt));
    for (const r of rows) decided.set(`${r.advisoryId} ${r.productId}`, r.decision);
  }
  return wanted.flatMap((m) => {
    if (m.tier !== "possible") return [m];
    const decision = decided.get(`${m.advisoryId} ${m.productId}`);
    if (decision === "rejected") return [];
    return decision === "confirmed" ? [{ ...m, tier: "name" as const }] : [m];
  });
}
