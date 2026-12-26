import { afterAll, beforeEach, expect, test } from "bun:test";
import { fixtureAdvisoryDraftReaders, readAdvisoryFixture } from "@sti/testing";
import { sql } from "drizzle-orm";
import { readAdvisoryPage } from "../advisories/read-advisory-page.ts";
import { rebuildAdvisories } from "../advisories/rebuild-advisories.ts";
import { schema } from "../index.ts";
import { storeSourceRecords } from "../sync/store-source-records.ts";
import { registerSource } from "../sync/sync-state-store.ts";
import { createTestDb } from "../test-database.ts";
import { readAdminAudit } from "./admin-audit-store.ts";
import { readZeroDayLabels, removeZeroDayLabel, setZeroDayLabel } from "./zero-day-labels-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const NOW = new Date("2026-12-24T12:00:00Z");
const CVE = "CVE-2026-10003";
const LABEL = {
  advisoryDisplayId: CVE,
  proofUrl: "https://vendor.example.com/psirt/2026-1",
  statedBy: "Vendor",
  statedOn: "2026-12-20",
};

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE sources, advisories, zero_day_labels, admin_audit RESTART IDENTITY CASCADE`,
  );
  const payload = await readAdvisoryFixture(`cve-list-${CVE}.json`);
  await registerSource(db, { id: "cve-list", route: "aggregator" });
  await storeSourceRecords(
    db,
    "cve-list",
    [{ externalId: CVE, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    NOW,
  );
  await rebuild();
});

const rebuild = () => rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: NOW });
const page = () => readAdvisoryPage(db, CVE, { readers: [], attributionFor: () => undefined });

test("a label is set with its proof, shown on the Advisory page, and survives a rebuild", async () => {
  expect((await page())?.zeroDay).toBeNull();
  expect(await setZeroDayLabel(db, LABEL, NOW)).toBeTrue();
  const shown = { proofUrl: LABEL.proofUrl, statedBy: "Vendor", statedOn: "2026-12-20" };
  expect((await page())?.zeroDay).toEqual(shown);

  // A rebuild that recreates the Advisory row with a new ID.
  await db.execute(sql`DELETE FROM advisories`);
  await db.execute(sql`UPDATE source_records SET merge_pending = true`);
  await rebuild();
  expect((await page())?.zeroDay).toEqual(shown);
  expect(await readZeroDayLabels(db)).toEqual([{ ...LABEL, labelledAt: NOW, shownOn: CVE }]);
});

test("a label set by an old display ID still shows through its Alias, and an orphan says so", async () => {
  // As if labelled while GHSA-only; the rebuild since gave the Advisory its CVE as display ID.
  const [advisory] = await db.select({ id: schema.advisories.id }).from(schema.advisories);
  await db
    .insert(schema.aliases)
    .values({ alias: "GHSA-aaaa-bbbb-cccc", advisoryId: advisory?.id as number, kind: "GHSA" });
  await db.insert(schema.zeroDayLabels).values([
    { ...LABEL, advisoryDisplayId: "GHSA-aaaa-bbbb-cccc", labelledAt: NOW },
    { ...LABEL, advisoryDisplayId: "CVE-2000-0001", labelledAt: NOW },
  ]);
  expect((await page())?.zeroDay).toMatchObject({ statedBy: "Vendor" });
  expect((await readZeroDayLabels(db)).map((l) => [l.advisoryDisplayId, l.shownOn])).toEqual([
    ["CVE-2000-0001", null],
    ["GHSA-aaaa-bbbb-cccc", CVE],
  ]);
});

test("replacing and removing a label are audited; an unknown Advisory changes nothing", async () => {
  expect(await setZeroDayLabel(db, { ...LABEL, advisoryDisplayId: "CVE-2000-0001" }, NOW)).toBe(
    false,
  );
  await setZeroDayLabel(db, LABEL, NOW);
  await setZeroDayLabel(db, { ...LABEL, statedBy: "CISA" }, NOW);
  expect(await removeZeroDayLabel(db, CVE, NOW)).toBeTrue();
  expect(await removeZeroDayLabel(db, CVE, NOW)).toBeFalse();
  expect(await readZeroDayLabels(db)).toEqual([]);
  expect(
    (await readAdminAudit(db, { limit: 100 })).items.map((a) => [a.action, a.before, a.after]),
  ).toEqual([
    ["zero-day.remove", { ...LABEL, statedBy: "CISA" }, null],
    ["zero-day.set", LABEL, { ...LABEL, statedBy: "CISA" }],
    ["zero-day.set", null, LABEL],
  ]);
});

test("the database refuses a proof link that is not https", async () => {
  await expect(
    setZeroDayLabel(db, { ...LABEL, proofUrl: "javascript:alert(1)" }, NOW),
  ).rejects.toThrow();
});
