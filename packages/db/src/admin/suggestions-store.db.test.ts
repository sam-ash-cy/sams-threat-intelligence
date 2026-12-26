import { afterAll, beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { schema } from "../index.ts";
import { createTestDb } from "../test-database.ts";
import { readAdminAudit } from "./admin-audit-store.ts";
import {
  decideSuggestion,
  deleteOldDecidedSuggestions,
  MAX_WAITING_SUGGESTIONS,
  readWaitingSuggestions,
  rejectSuggestions,
  saveSuggestion,
} from "./suggestions-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const NOW = new Date("2026-12-24T12:00:00Z");
const NEW_PRODUCT = { kind: "product", productName: "Acme Router", details: "" } as const;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE products, suggestions, admin_audit RESTART IDENTITY CASCADE`);
  await db.insert(schema.products).values({ slug: "nginx", name: "nginx" });
});

test("a Suggestion waits in the queue until the Admin decides it, with one audit row", async () => {
  expect(await saveSuggestion(db, NEW_PRODUCT, NOW)).toEqual({ result: "received" });
  const identifier = {
    kind: "identifier",
    productName: "nginx",
    productSlug: "nginx",
    details: "cpe:2.3:a:f5:nginx",
  } as const;
  expect(await saveSuggestion(db, identifier, NOW)).toEqual({ result: "received" });

  const waiting = await readWaitingSuggestions(db);
  expect(waiting).toEqual([
    { id: 1, ...NEW_PRODUCT, productSlug: null, suggestedAt: NOW },
    { id: 2, ...identifier, suggestedAt: NOW },
  ]);

  expect(await decideSuggestion(db, { id: 1, decision: "rejected", now: NOW })).toBeTrue();
  expect(await decideSuggestion(db, { id: 1, decision: "accepted", now: NOW })).toBeFalse();
  expect(await decideSuggestion(db, { id: 99, decision: "accepted", now: NOW })).toBeFalse();
  expect((await readWaitingSuggestions(db)).map((s) => s.id)).toEqual([2]);

  const [entry, ...more] = (await readAdminAudit(db, { limit: 100 })).items;
  expect(more).toEqual([]);
  expect(entry).toMatchObject({
    action: "suggestion.decide",
    target: "suggestion 1",
    before: { kind: "product", productSlug: null, decision: null },
    after: { decision: "rejected" },
  });
});

test("a new Product already tracked by name or slug is linked, not queued", async () => {
  for (const productName of ["NGINX", "nginx", " Nginx"]) {
    expect(
      await saveSuggestion(db, { ...NEW_PRODUCT, productName: productName.trim() }, NOW),
    ).toEqual({
      result: "already-tracked",
      productSlug: "nginx",
    });
  }
  expect(await readWaitingSuggestions(db)).toEqual([]);
});

test("an Identifier, feed or correction must name a tracked Product", async () => {
  const feed = { kind: "feed", productName: "x", productSlug: "missing", details: "" } as const;
  expect(await saveSuggestion(db, feed, NOW)).toEqual({ result: "unknown-product" });
  expect(await readWaitingSuggestions(db)).toEqual([]);
});

test("a full queue refuses new Suggestions", async () => {
  await db.insert(schema.suggestions).values(
    Array.from({ length: MAX_WAITING_SUGGESTIONS }, (_, i) => ({
      kind: "product",
      productName: `p${i}`,
      details: "",
    })),
  );
  // Sent together, none passes the cap.
  const answers = await Promise.all([1, 2, 3].map(() => saveSuggestion(db, NEW_PRODUCT, NOW)));
  expect(answers).toEqual(Array(3).fill({ result: "queue-full" }));
});

test("rejects several Suggestions at once and deletes decided ones after 180 days", async () => {
  const [one, two] = await db
    .insert(schema.suggestions)
    .values([
      { kind: "product", productName: "One", details: "" },
      { kind: "product", productName: "Two", details: "" },
    ])
    .returning({ id: schema.suggestions.id });
  if (one === undefined || two === undefined) throw new Error("not inserted");
  const decidedAt = new Date("2026-01-02T00:00:00Z");
  expect(await rejectSuggestions(db, { ids: [one.id, two.id, 999_999], now: decidedAt })).toBe(2);
  expect(await rejectSuggestions(db, { ids: [one.id], now: decidedAt })).toBe(0);
  expect(await deleteOldDecidedSuggestions(db, new Date("2026-06-30T00:00:00Z"))).toBe(0);
  expect(await deleteOldDecidedSuggestions(db, new Date("2026-07-02T00:00:00Z"))).toBe(2);
});
