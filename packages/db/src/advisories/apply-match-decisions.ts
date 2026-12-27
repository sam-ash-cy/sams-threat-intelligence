import type { MatchDecision } from "@sti/core";
import { eq, inArray } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { matchDecisions, products } from "../schema.ts";
import { splitIntoBatches } from "../split-into-batches.ts";
import type { WantedMatch } from "./save-matches.ts";

/**
 * The matcher's side: drops rejected possible Matches and lifts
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
