import { afterAll, beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { createTestDb } from "../test-database.ts";
import { readAdminAudit, recordAdminAudit } from "./admin-audit-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());
beforeEach(() => db.execute(sql`TRUNCATE admin_audit`));

const day = (d: number) => new Date(Date.UTC(2026, 11, d, 12));

async function seed() {
  for (let d = 1; d <= 5; d++) {
    await recordAdminAudit(db, {
      at: day(d),
      action: d % 2 === 0 ? "catalog.save" : "zero-day.set",
      target: `CVE-2026-${d}_x`,
      before: null,
      after: { d },
    });
  }
}

test("pages newest first and counts every row", async () => {
  await seed();
  const first = await readAdminAudit(db, { limit: 2 });
  expect(first.total).toBe(5);
  expect(first.items.map((e) => e.target)).toEqual(["CVE-2026-5_x", "CVE-2026-4_x"]);
  const last = await readAdminAudit(db, { limit: 2, offset: 4 });
  expect(last.items.map((e) => e.target)).toEqual(["CVE-2026-1_x"]);
});

test("filters by action, target text and date range", async () => {
  await seed();
  const saves = await readAdminAudit(db, { limit: 25, action: "catalog.save" });
  expect(saves.items.map((e) => e.target)).toEqual(["CVE-2026-4_x", "CVE-2026-2_x"]);
  expect((await readAdminAudit(db, { limit: 25, target: "cve-2026-3" })).total).toBe(1);
  // LIKE wildcards in the text match only themselves.
  expect((await readAdminAudit(db, { limit: 25, target: "%" })).total).toBe(0);
  expect((await readAdminAudit(db, { limit: 25, target: "_x" })).total).toBe(5);
  const range = await readAdminAudit(db, { limit: 25, from: day(2), to: day(4) });
  expect(range.items.map((e) => e.target)).toEqual(["CVE-2026-3_x", "CVE-2026-2_x"]);
});
