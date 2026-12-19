import type { MatchTier } from "@sti/core";
import { and, eq, inArray } from "drizzle-orm";
import { splitIntoBatches } from "../catalog/load-catalog-into-db.ts";
import type { Database } from "../open-db.ts";
import { advisoryProducts } from "../schema.ts";

/**
 * Makes the stored Matches (`advisory_products`) of the Advisories in scope
 * equal the matcher's result (ADR-0005, ADR-0028): new Matches are added, gone ones removed, and a Match whose tier
 * or Identifier changed is updated. Unchanged Matches, and their `matched_at`,
 * are left alone, so running it again writes nothing.
 */

export interface WantedMatch {
  readonly advisoryId: number;
  readonly productId: number;
  readonly tier: MatchTier;
  readonly identifierId: number;
}

export interface SavedMatchCounts {
  readonly added: number;
  readonly removed: number;
  readonly changed: number;
  readonly unchanged: number;
}

const ROWS_PER_STATEMENT = 1_000;
const keyOf = (advisoryId: number, productId: number) => `${advisoryId}:${productId}`;

export async function saveMatches(
  db: Database,
  wanted: readonly WantedMatch[],
  now: Date,
  /** Advisories whose Matches are left exactly as they are. */
  frozenAdvisoryIds: ReadonlySet<number>,
  /** The Advisories whose Matches are compared; every wanted Match's Advisory must be in it. */
  scopeAdvisoryIds: ReadonlySet<number>,
): Promise<SavedMatchCounts> {
  const stored: (typeof advisoryProducts.$inferSelect)[] = [];
  for (const slice of splitIntoBatches([...scopeAdvisoryIds], ROWS_PER_STATEMENT)) {
    const rows = await db
      .select()
      .from(advisoryProducts)
      .where(inArray(advisoryProducts.advisoryId, slice));
    stored.push(...rows.filter((m) => !frozenAdvisoryIds.has(m.advisoryId)));
  }
  const storedByKey = new Map(stored.map((m) => [keyOf(m.advisoryId, m.productId), m]));
  const wantedByKey = new Map(wanted.map((m) => [keyOf(m.advisoryId, m.productId), m]));

  const removedByAdvisory = new Map<number, number[]>();
  for (const m of stored) {
    if (wantedByKey.has(keyOf(m.advisoryId, m.productId))) continue;
    const list = removedByAdvisory.get(m.advisoryId);
    if (list === undefined) removedByAdvisory.set(m.advisoryId, [m.productId]);
    else list.push(m.productId);
  }
  let removed = 0;
  for (const [advisoryId, productIds] of removedByAdvisory) {
    await db
      .delete(advisoryProducts)
      .where(
        and(
          eq(advisoryProducts.advisoryId, advisoryId),
          inArray(advisoryProducts.productId, productIds),
        ),
      );
    removed += productIds.length;
  }

  const added: WantedMatch[] = [];
  let changed = 0;
  let unchanged = 0;
  for (const m of wanted) {
    const s = storedByKey.get(keyOf(m.advisoryId, m.productId));
    if (s === undefined) added.push(m);
    else if (s.tier !== m.tier || s.identifierId !== m.identifierId) {
      await db
        .update(advisoryProducts)
        .set({ tier: m.tier, identifierId: m.identifierId })
        .where(
          and(
            eq(advisoryProducts.advisoryId, m.advisoryId),
            eq(advisoryProducts.productId, m.productId),
          ),
        );
      changed += 1;
    } else unchanged += 1;
  }
  for (const slice of splitIntoBatches(added, ROWS_PER_STATEMENT)) {
    await db.insert(advisoryProducts).values(slice.map((m) => ({ ...m, matchedAt: now })));
  }
  return { added: added.length, removed, changed, unchanged };
}
