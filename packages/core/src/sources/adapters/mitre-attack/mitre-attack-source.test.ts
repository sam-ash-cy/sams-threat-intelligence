import { expect, test } from "bun:test";
import { syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import {
  type AttackRecord,
  attackPageUrl,
  MITRE_ATTACK_URL,
  mitreAttackSource,
  readAttackObject,
} from "./mitre-attack-source.ts";

const NOW = new Date("2026-12-24T12:00:00Z");
/** Objects cut from the real enterprise bundle of 2026-12-24, as MITRE wrote them. */
const recorded = await Bun.file(
  new URL("./fixtures/enterprise-attack-sample.json", import.meta.url),
).text();
const sync = (response: Response) =>
  syncSourceWithFakes(mitreAttackSource, { routes: { [MITRE_ATTACK_URL]: response }, now: NOW });

test("is a well-formed dataset Source with no key, checked weekly, crediting MITRE's terms", () => {
  expect(() => checkSourceDefinition(mitreAttackSource)).not.toThrow();
  expect(mitreAttackSource).toMatchObject({
    route: "dataset",
    key: "none",
    syncIntervalMinutes: 7 * 24 * 60,
    builds: "threat-profiles",
    terms: { commercial: "allowed", logos: "not-allowed", review: "reviewed" },
  });
  expect(mitreAttackSource.attribution.notice).toContain(
    "MITRE ATT&CK® and ATT&CK® are registered trademarks",
  );
});

test("yields groups, software, campaigns and techniques by ATT&CK ID, and the relations kept", async () => {
  const { drafts, error, calls } = await sync(new Response(recorded, { headers: { etag: '"a"' } }));
  expect(error).toBeUndefined();
  expect(calls).toHaveLength(1);
  const profiles = drafts.filter((d) => (d.payload as AttackRecord).record === "profile");
  expect(profiles.map((d) => d.externalId).sort()).toEqual(
    ["C0028", "G0007", "G0034", "S0002", "S0023", "T1059", "T1059.001", "T1066"].sort(),
  );
  const apt28 = profiles.find((d) => d.externalId === "G0007");
  expect(apt28?.payload).toMatchObject({
    kind: "actor",
    name: "APT28",
    aliases: expect.arrayContaining(["Fancy Bear", "Sofacy"]),
    retired: false,
  });
  expect(JSON.stringify(apt28?.payload)).not.toContain("(Citation:");
  expect(apt28?.modifiedAt).toBeInstanceOf(Date);
  // A revoked technique is kept as retired, so its earlier record stops counting.
  expect(profiles.find((d) => d.externalId === "T1066")?.payload).toMatchObject({ retired: true });
  const relationTypes = drafts
    .map((d) => d.payload as AttackRecord)
    .filter((p) => p.record === "relation")
    .map((p) => p.type);
  // `mitigates` (a course of action) is passed over.
  expect(new Set(relationTypes)).toEqual(new Set(["uses", "attributed-to", "subtechnique-of"]));
});

test("an unchanged bundle costs a 304 and yields nothing", async () => {
  const { drafts, error } = await sync(new Response(null, { status: 304 }));
  expect(error).toBeUndefined();
  expect(drafts).toEqual([]);
});

test("a response that is not a STIX bundle, or has no profiles, fails the Sync", async () => {
  for (const body of [
    "<html>",
    '{"type": "bundle", "objects": []}',
    '{"objects": [{"type": "identity", "id": "x"}]}',
  ]) {
    const { error } = await sync(new Response(body));
    expect(error).toMatchObject({ failure: "invalid-response" });
  }
});

test("an object without an ATT&CK ID or with a bad shape is left out, not stored", () => {
  expect(
    readAttackObject({
      type: "intrusion-set",
      id: "intrusion-set--00000000-0000-0000-0000-000000000000",
      name: "X",
    }),
  ).toBe("bad");
  expect(readAttackObject({ type: "course-of-action", id: "x" })).toBe("skip");
  expect(readAttackObject("text")).toBe("bad");
});

test("links each kind to its page on attack.mitre.org", () => {
  expect(attackPageUrl("actor", "G0007")).toBe("https://attack.mitre.org/groups/G0007");
  expect(attackPageUrl("tool", "S0002")).toBe("https://attack.mitre.org/software/S0002");
  expect(attackPageUrl("technique", "T1059.001")).toBe(
    "https://attack.mitre.org/techniques/T1059/001",
  );
});
