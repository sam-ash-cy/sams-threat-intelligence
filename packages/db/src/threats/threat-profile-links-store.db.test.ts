import { afterAll, beforeEach, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { advisories, aliases, threatProfiles } from "../schema.ts";
import { registerSource } from "../sync/sync-state-store.ts";
import { createTestDb } from "../test-database.ts";
import { readThreatProfileList, readThreatProfilePage } from "./read-threat-profiles.ts";
import { decideThreatLink, readThreatLinkCandidates } from "./threat-profile-links-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const APT28 = { sourceId: "mitre-attack", externalId: "G0007" };
const GHSA = "GHSA-aaaa-bbbb-cccc";
const CVE = "CVE-2026-1";

beforeEach(async () => {
  await db.execute(sql`TRUNCATE sources, advisories, admin_audit RESTART IDENTITY CASCADE`);
  await registerSource(db, { id: "mitre-attack", route: "dataset" });
  await db
    .insert(threatProfiles)
    .values({ kind: "actor", ...APT28, name: "APT28", description: "" });
  await saveAdvisory(GHSA);
});

async function saveAdvisory(displayId: string) {
  const [row] = await db
    .insert(advisories)
    .values({ displayId, title: "Used by G0007", description: "" })
    .returning({ id: advisories.id });
  const advisoryId = row?.id as number;
  await db.insert(aliases).values({ alias: displayId, advisoryId, kind: "ghsa" });
  return advisoryId;
}

/** What a rebuild does when a GHSA-only Advisory gains its CVE. */
async function giveItsCve() {
  const [row] = await db
    .update(advisories)
    .set({ displayId: CVE })
    .where(eq(advisories.displayId, GHSA))
    .returning({ id: advisories.id });
  await db.insert(aliases).values({ alias: CVE, advisoryId: row?.id as number, kind: "cve" });
}

const decide = (displayId: string, decision: "confirmed" | "rejected", day: number) =>
  decideThreatLink(db, {
    profile: APT28,
    target: { kind: "advisory", displayId },
    decision,
    now: new Date(Date.UTC(2026, 11, day)),
  });
const shownAdvisories = async () => {
  const page = await readThreatProfilePage(db, APT28.sourceId, APT28.externalId);
  const [listed] = (await readThreatProfileList(db, {})).items;
  expect(listed?.advisoryCount).toBe(page?.advisories.length as number);
  return page?.advisories.map((a) => a.displayId);
};

test("a confirmed link stays when its Advisory's display ID changes", async () => {
  expect(await decide(GHSA, "confirmed", 1)).toBe(true);
  await giveItsCve();
  expect(await shownAdvisories()).toEqual([CVE]);
  expect(await readThreatLinkCandidates(db)).toEqual([]);
});

test("a rejected mention does not come back when its Advisory's display ID changes", async () => {
  await decide(GHSA, "rejected", 1);
  await giveItsCve();
  expect(await shownAdvisories()).toEqual([]);
  expect(await readThreatLinkCandidates(db)).toEqual([]);
});

test("the newest decision counts when an Advisory was decided under two of its IDs", async () => {
  await decide(GHSA, "confirmed", 1);
  await giveItsCve();
  await decide(CVE, "confirmed", 2);
  expect(await shownAdvisories()).toEqual([CVE]);
  await decide(CVE, "rejected", 3);
  expect(await shownAdvisories()).toEqual([]);
});
