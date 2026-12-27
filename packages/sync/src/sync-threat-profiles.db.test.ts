import { afterAll, expect, test } from "bun:test";
import {
  MISP_GALAXY_CLUSTERS,
  MITRE_ATTACK_URL,
  mispGalaxySource,
  mitreAttackSource,
  type Source,
  type SyncClock,
} from "@sti/core";
import {
  readThreatProfileList,
  readThreatProfilePage,
  rebuildThreatProfiles,
  schema,
} from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { createFakeFetch, fakeResolveHostAddresses } from "@sti/testing";
import { eq } from "drizzle-orm";
import { createSyncRunner } from "./create-sync-runner.ts";

/** ATT&CK and the MISP galaxy through the real runner and database. */

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const clock: SyncClock = { now: () => new Date("2026-12-24T12:00:00Z"), sleep: async () => {} };
const fixture = (path: string) =>
  Bun.file(new URL(`../../core/src/sources/adapters/${path}`, import.meta.url)).text();
const bundle = await fixture("mitre-attack/fixtures/enterprise-attack-sample.json");
const actors = await fixture("misp-galaxy/fixtures/threat-actor-sample.json");
const tools = await fixture("misp-galaxy/fixtures/tool-sample.json");

function sync(source: Source, routes: Record<string, Response>) {
  const { fetch } = createFakeFetch(routes);
  return createSyncRunner({
    db,
    fetch,
    resolveHostAddresses: fakeResolveHostAddresses(),
    clock,
    keys: new Map(),
  }).runSource(source);
}
const syncMisp = () =>
  sync(mispGalaxySource, {
    [MISP_GALAXY_CLUSTERS["threat-actor"].url]: new Response(actors),
    [MISP_GALAXY_CLUSTERS.tool.url]: new Response(tools),
  });
const page = (sourceId: string, externalId: string) =>
  readThreatProfilePage(db, sourceId, externalId);

test("MISP first, then ATT&CK: profiles, aliases and relations, linked only where MISP cites ATT&CK", async () => {
  expect(await syncMisp()).toMatchObject({ result: "succeeded", records: { inserted: 4 } });
  // Nothing from ATT&CK yet: the MISP profiles stand alone.
  expect((await page("misp-galaxy", "5b4ee3ea-eee3-4c8e-8323-85ae32658754"))?.relations).toEqual(
    [],
  );

  expect(
    await sync(mitreAttackSource, {
      [MITRE_ATTACK_URL]: new Response(bundle, { headers: { etag: '"a"' } }),
    }),
  ).toMatchObject({ result: "succeeded" });

  const apt28 = await page("mitre-attack", "G0007");
  expect(apt28).toMatchObject({
    kind: "actor",
    name: "APT28",
    url: "https://attack.mitre.org/groups/G0007",
    aliases: expect.arrayContaining(["Fancy Bear"]),
  });
  const related = apt28?.relations.map((r) => `${r.direction} ${r.type} ${r.profile.externalId}`);
  expect(related).toEqual(
    expect.arrayContaining([
      "out uses S0023",
      "out uses S0002",
      "out uses T1059.001",
      // MISP's APT28 names this ATT&CK object's UUID; kept after an ATT&CK-only Sync.
      "in similar 5b4ee3ea-eee3-4c8e-8323-85ae32658754",
    ]),
  );
  expect(apt28?.relations.every((r) => r.claim === "reported")).toBe(true);
  // The relation to an object outside the sample (unknown) is left out, as is the revoked technique.
  expect(await page("mitre-attack", "T1066")).toBeNull();
  expect((await page("mitre-attack", "C0028"))?.relations).toEqual([
    expect.objectContaining({
      type: "attributed-to",
      direction: "out",
      profile: expect.objectContaining({ externalId: "G0034" }),
    }),
  ]);
  expect((await page("mitre-attack", "T1059.001"))?.relations).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: "subtechnique-of", direction: "out" }),
    ]),
  );
  // Mimikatz in MISP names ATT&CK's Mimikatz UUID.
  expect(
    (await page("mitre-attack", "S0002"))?.relations.map((r) => `${r.type} ${r.profile.sourceId}`),
  ).toContain("similar misp-galaxy");

  const tools = await readThreatProfileList(db, { kind: "tool" });
  expect(tools.items.map((t) => `${t.sourceId} ${t.name}`)).toEqual([
    // By name, then in the order first stored.
    "misp-galaxy Mimikatz",
    "mitre-attack Mimikatz",
    "misp-galaxy Tinba",
  ]);
});

test("a rebuild keeps profile IDs and the Admin's assessed relations, and drops what a Source retired", async () => {
  const idOf = async (externalId: string) =>
    (
      await db
        .select({ id: schema.threatProfiles.id })
        .from(schema.threatProfiles)
        .where(eq(schema.threatProfiles.externalId, externalId))
    )[0]?.id as number;
  const apt28 = await idOf("G0007");
  const sandworm = await idOf("G0034");
  await db.insert(schema.threatRelations).values({
    fromId: apt28,
    toId: sandworm,
    type: "overlaps",
    sourceId: "mitre-attack",
    claim: "assessed",
    reason: "Shared infrastructure.",
  });

  // ATT&CK revokes CHOPSTICK.
  const revoked = JSON.parse(bundle);
  for (const o of revoked.objects) if (o.name === "CHOPSTICK") o.revoked = true;
  expect(
    await sync(mitreAttackSource, { [MITRE_ATTACK_URL]: new Response(JSON.stringify(revoked)) }),
  ).toMatchObject({ result: "succeeded" });

  expect(await idOf("G0007")).toBe(apt28);
  expect(await page("mitre-attack", "S0023")).toBeNull();
  const relations = (await page("mitre-attack", "G0007"))?.relations ?? [];
  expect(relations.map((r) => r.profile.externalId)).not.toContain("S0023");
  expect(relations).toContainEqual(
    expect.objectContaining({ type: "overlaps", claim: "assessed" }),
  );
  // Rebuilding again changes nothing.
  const before = await readThreatProfileList(db, {});
  expect(await rebuildThreatProfiles(db)).toMatchObject({ unreadable: 0 });
  expect(await readThreatProfileList(db, {})).toEqual(before);
});

test("a value MISP removes from its file goes, with its relations; rebuilds never overlap", async () => {
  const trimmed = JSON.parse(tools);
  trimmed.values = trimmed.values.filter((v: { value: string }) => v.value !== "Mimikatz");
  expect(
    await sync(mispGalaxySource, {
      [MISP_GALAXY_CLUSTERS["threat-actor"].url]: new Response(actors),
      [MISP_GALAXY_CLUSTERS.tool.url]: new Response(JSON.stringify(trimmed)),
    }),
  ).toMatchObject({ result: "succeeded" });
  const tools2 = await readThreatProfileList(db, { kind: "tool" });
  expect(tools2.items.map((t) => `${t.sourceId} ${t.name}`)).toEqual([
    "mitre-attack Mimikatz",
    "misp-galaxy Tinba",
  ]);
  expect(
    (await page("mitre-attack", "S0002"))?.relations.map((r) => r.profile.sourceId),
  ).not.toContain("misp-galaxy");

  // Two at once, as two Sources' Syncs can: the second waits, and nothing is lost.
  const before = await readThreatProfileList(db, {});
  await Promise.all([rebuildThreatProfiles(db), rebuildThreatProfiles(db)]);
  expect(await readThreatProfileList(db, {})).toEqual(before);
});

const idOf = async (externalId: string) =>
  (
    await db
      .select({ id: schema.threatProfiles.id })
      .from(schema.threatProfiles)
      .where(eq(schema.threatProfiles.externalId, externalId))
  )[0]?.id as number;
const syncAttack = (objects: unknown[]) =>
  sync(mitreAttackSource, {
    [MITRE_ATTACK_URL]: new Response(JSON.stringify({ ...JSON.parse(bundle), objects })),
  });

test("a profile the Admin wrote about stays when its Source drops it", async () => {
  const objects: { name?: string }[] = JSON.parse(bundle).objects;
  await syncAttack(objects);
  await db.insert(schema.threatRelations).values({
    fromId: await idOf("S0023"),
    toId: await idOf("G0034"),
    type: "overlaps",
    sourceId: "mitre-attack",
    claim: "assessed",
    reason: "Shared code.",
  });
  await db.insert(schema.threatProfileLinks).values({
    profileId: await idOf("S0002"),
    advisoryDisplayId: "CVE-2026-1",
    decision: "confirmed",
  });
  // A rejected mention is no reason to keep a profile.
  await db.insert(schema.threatProfileLinks).values({
    profileId: await idOf("C0028"),
    advisoryDisplayId: "CVE-2026-1",
    decision: "rejected",
  });

  const dropped = ["2015 Ukraine Electric Power Attack", "CHOPSTICK", "Mimikatz", "Sandworm Team"];
  expect(await syncAttack(objects.filter((o) => !dropped.includes(o.name ?? "")))).toMatchObject({
    result: "succeeded",
  });
  expect((await page("mitre-attack", "S0023"))?.relations).toEqual([
    expect.objectContaining({ claim: "assessed", reason: "Shared code." }),
  ]);
  expect(await page("mitre-attack", "G0034")).not.toBeNull();
  expect(await page("mitre-attack", "S0002")).not.toBeNull();
  expect(await page("mitre-attack", "C0028")).toBeNull();
  expect(await db.$count(schema.threatProfileLinks)).toBe(1);
});

test("an unreadable record is not taken for a removed profile", async () => {
  await db.delete(schema.threatProfileLinks);
  await db.delete(schema.threatRelations).where(eq(schema.threatRelations.claim, "assessed"));
  const objects: { name?: string }[] = JSON.parse(bundle).objects;
  await syncAttack(objects);

  // Mimikatz loses its name upstream: the object no longer reads, but it is still there.
  await syncAttack(objects.map((o) => (o.name === "Mimikatz" ? { ...o, name: "" } : o)));
  expect(await page("mitre-attack", "S0002")).toMatchObject({ name: "Mimikatz" });

  // A stored record our own reader no longer accepts keeps its profile too.
  await db
    .update(schema.sourceRecords)
    .set({ payload: {} })
    .where(eq(schema.sourceRecords.externalId, "S0002"));
  expect(await rebuildThreatProfiles(db)).toMatchObject({ unreadable: 1 });
  expect(await page("mitre-attack", "S0002")).toMatchObject({ name: "Mimikatz" });

  // Gone from a whole, readable dataset: now it is removed.
  await syncAttack(objects.filter((o) => o.name !== "Mimikatz"));
  expect(await page("mitre-attack", "S0002")).toBeNull();
});

test("a MISP value that never reads stays, and does not keep the removed ones", async () => {
  await syncMisp();
  const { values: toolValues } = JSON.parse(tools);
  const { values: actorValues } = JSON.parse(actors);
  const [removed, ...others] = actorValues;
  const unreadable = toolValues.map((v: { value: string }) =>
    v.value === "Mimikatz" ? { ...v, value: "" } : v,
  );
  await sync(mispGalaxySource, {
    [MISP_GALAXY_CLUSTERS["threat-actor"].url]: new Response(JSON.stringify({ values: others })),
    [MISP_GALAXY_CLUSTERS.tool.url]: new Response(JSON.stringify({ values: unreadable })),
  });
  const mimikatz = toolValues.find((v: { value: string }) => v.value === "Mimikatz");
  expect(await page("misp-galaxy", mimikatz.uuid)).toMatchObject({ name: "Mimikatz" });
  expect(await page("misp-galaxy", removed.uuid)).toBeNull();
});
