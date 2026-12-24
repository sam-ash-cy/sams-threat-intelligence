import { type SuggestionKind, type SuggestionRequest, slugify } from "@sti/core";
import { and, asc, count, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { Database } from "../open-db.ts";
import { products, suggestions } from "../schema.ts";
import { recordAdminAudit } from "./admin-audit-store.ts";

/**
 * Visitor Suggestions and the Admin's decisions on them (ADR-0015, ADR-0067).
 * Saving keeps only the form's fields; each decision is one `admin_audit` row.
 */

/**
 * Most Suggestions waiting at once, so a flood cannot fill the database; past
 * it new ones are refused until the Admin works through the queue.
 */
export const MAX_WAITING_SUGGESTIONS = 500;

export type SaveSuggestionResult =
  | { result: "received" }
  | { result: "already-tracked"; productSlug: string }
  | { result: "queue-full" }
  | { result: "unknown-product" };

/**
 * Queues a Suggestion. A new Product whose name or slug is already in the
 * Catalog is not queued: the answer links to it instead (ADR-0016). Any
 * other kind must name a tracked Product's slug.
 */
export async function saveSuggestion(
  db: Database,
  suggestion: Omit<SuggestionRequest, "website">,
  now: Date,
): Promise<SaveSuggestionResult> {
  if (suggestion.kind === "product") {
    const [tracked] = await db
      .select({ slug: products.slug })
      .from(products)
      .where(
        or(
          eq(products.slug, slugify(suggestion.productName)),
          sql`lower(${products.name}) = lower(${suggestion.productName})`,
        ),
      )
      .limit(1);
    if (tracked !== undefined) return { result: "already-tracked", productSlug: tracked.slug };
  } else {
    const [tracked] = await db
      .select({ slug: products.slug })
      .from(products)
      .where(eq(products.slug, suggestion.productSlug ?? ""));
    if (tracked === undefined) return { result: "unknown-product" };
  }
  return db.transaction(async (tx) => {
    // One save at a time, so requests sent together cannot all pass the cap.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('suggestions'))`);
    const [waiting] = await tx
      .select({ n: count() })
      .from(suggestions)
      .where(isNull(suggestions.decision));
    if ((waiting?.n ?? 0) >= MAX_WAITING_SUGGESTIONS) return { result: "queue-full" } as const;
    await tx.insert(suggestions).values({
      kind: suggestion.kind,
      productName: suggestion.productName,
      productSlug: suggestion.kind === "product" ? null : (suggestion.productSlug ?? null),
      details: suggestion.details,
      suggestedAt: now,
    });
    return { result: "received" } as const;
  });
}

/** The Suggestions waiting for the Admin, oldest first. */
export async function readWaitingSuggestions(db: Database): Promise<
  {
    id: number;
    kind: SuggestionKind;
    productName: string;
    productSlug: string | null;
    details: string;
    suggestedAt: Date;
  }[]
> {
  const rows = await db
    .select({
      id: suggestions.id,
      kind: suggestions.kind,
      productName: suggestions.productName,
      productSlug: suggestions.productSlug,
      details: suggestions.details,
      suggestedAt: suggestions.suggestedAt,
    })
    .from(suggestions)
    .where(isNull(suggestions.decision))
    .orderBy(asc(suggestions.suggestedAt), asc(suggestions.id))
    .limit(MAX_WAITING_SUGGESTIONS);
  // The column's check constraint allows only these kinds.
  return rows.map((r) => ({ ...r, kind: r.kind as SuggestionKind }));
}

/**
 * Accepts or rejects a waiting Suggestion, with its audit row. Accepting only
 * records the decision: the Admin then saves the change in the Catalog editor,
 * through the `catalog:load` checks. False when none is waiting with that ID.
 */
export async function decideSuggestion(
  db: Database,
  { id, decision, now }: { id: number; decision: "accepted" | "rejected"; now: Date },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [decided] = await tx
      .update(suggestions)
      .set({ decision, decidedAt: now })
      .where(and(eq(suggestions.id, id), isNull(suggestions.decision)))
      .returning({ kind: suggestions.kind, productSlug: suggestions.productSlug });
    if (decided === undefined) return false;
    // Our own values only: the Visitor's free text stays out of the audit log.
    await recordAdminAudit(tx, {
      at: now,
      action: "suggestion.decide",
      target: `suggestion ${id}`,
      before: { kind: decided.kind, productSlug: decided.productSlug, decision: null },
      after: { decision },
    });
    return true;
  });
}

/**
 * Rejects several waiting Suggestions at once, one `admin_audit` row each, as
 * `decideSuggestion` writes. Returns how many were still waiting.
 */
export async function rejectSuggestions(
  db: Database,
  { ids, now }: { ids: readonly number[]; now: Date },
): Promise<number> {
  return db.transaction(async (tx) => {
    const rejected = await tx
      .update(suggestions)
      .set({ decision: "rejected", decidedAt: now })
      .where(and(inArray(suggestions.id, [...ids]), isNull(suggestions.decision)))
      .returning({
        id: suggestions.id,
        kind: suggestions.kind,
        productSlug: suggestions.productSlug,
      });
    for (const { id, kind, productSlug } of rejected) {
      await recordAdminAudit(tx, {
        at: now,
        action: "suggestion.decide",
        target: `suggestion ${id}`,
        before: { kind, productSlug, decision: null },
        after: { decision: "rejected" },
      });
    }
    return rejected.length;
  });
}

/** Decided Suggestions are kept this long, then deleted; their audit rows stay. */
export const KEEP_DECIDED_SUGGESTIONS_DAYS = 180;

/** Deletes Suggestions decided over 180 days ago, and returns how many. */
export async function deleteOldDecidedSuggestions(db: Database, now: Date): Promise<number> {
  const before = new Date(now.getTime() - KEEP_DECIDED_SUGGESTIONS_DAYS * 86_400_000);
  const deleted = await db
    .delete(suggestions)
    .where(and(isNotNull(suggestions.decidedAt), lt(suggestions.decidedAt, before)))
    .returning({ id: suggestions.id });
  return deleted.length;
}
