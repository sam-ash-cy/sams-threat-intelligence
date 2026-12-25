import { afterAll, beforeEach, expect, test } from "bun:test";
import { Secret } from "@sti/core";
import { registerSource, schema } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { sql } from "drizzle-orm";
import { createApp } from "../create-app.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const PASSWORD = "correct horse battery staple";
const passwordHash = new Secret(await Bun.password.hash(PASSWORD, "argon2id"));
const NOW = new Date("2026-12-24T12:00:00Z");

const app = () =>
  createApp(db, {
    websiteDir: "/nonexistent",
    admin: { passwordHash },
    rateLimit: { requestsPerMinute: 1000, now: () => NOW.getTime() },
  });

const APT28 = { sourceId: "mitre-attack", externalId: "G0007" };
const MIMIKATZ = { sourceId: "mitre-attack", externalId: "S0002" };
const MISP_ACTOR = { sourceId: "misp-galaxy", externalId: "5e0a7cf2-6107-4d5f-9dd0-9df38b1fcba8" };
let bulletinId = 0;

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE admin_sessions, admin_audit, sources, advisories RESTART IDENTITY CASCADE`,
  );
  await registerSource(db, { id: "mitre-attack", route: "dataset" });
  await registerSource(db, { id: "misp-galaxy", route: "dataset" });
  await registerSource(db, { id: "a-blog", route: "feed" });
  await db.insert(schema.threatProfiles).values([
    { kind: "actor", ...APT28, name: "APT28", description: "" },
    { kind: "tool", ...MIMIKATZ, name: "Mimikatz", description: "" },
    { kind: "actor", ...MISP_ACTOR, name: "Sofacy", description: "" },
  ]);
  await db.insert(schema.advisories).values([
    {
      displayId: "CVE-2026-1",
      title: "Exploited by APT28",
      description: "Microsoft links it to G0007 and S0002.",
      publishedAt: new Date("2026-12-01T00:00:00Z"),
    },
    // A name alone is never a mention.
    { displayId: "CVE-2026-2", title: "Mimikatz-like tool", description: "No ATT&CK ID here." },
  ]);
  const [bulletin] = await db
    .insert(schema.bulletins)
    .values({
      sourceId: "a-blog",
      externalId: "post-1",
      title: "G0007 targets routers",
      url: "https://blog.example/post-1",
      publishedAt: new Date("2026-12-10T00:00:00Z"),
    })
    .returning({ id: schema.bulletins.id });
  bulletinId = bulletin?.id ?? 0;
});

/** Signs in; returns a request function that sends the cookie and, for writes, the CSRF token. */
async function signIn(site = app()) {
  const res = await site.request("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
  const { csrfToken } = (await res.json()) as { csrfToken: string };
  return (path: string, body?: unknown, token = csrfToken) =>
    site.request(`/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        cookie,
        "x-csrf-token": token,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

const json = async (res: Response) => (await res.json()) as { items: unknown[] };
type AuditRow = { action: string; target: string; before: unknown; after: unknown };
const auditOf = async (res: Response) => (await json(res)).items as AuditRow[];
const publicPage = async (ref: { sourceId: string; externalId: string }) =>
  (await (
    await app().request(`/api/threat-profiles/${ref.sourceId}/${ref.externalId}`)
  ).json()) as {
    relations: Record<string, unknown>[];
    advisories: unknown[];
    bulletins: unknown[];
  };

test("the threat routes need the session, and writes the CSRF token", async () => {
  expect((await app().request("/api/admin/threat-relations")).status).toBe(401);
  expect((await app().request("/api/admin/review/threat-links")).status).toBe(401);
  const admin = await signIn();
  const body = { from: MISP_ACTOR, to: APT28, type: "same-as", reason: "Same group." };
  expect((await admin("/threat-relations", body, "wrong")).status).toBe(403);
  expect((await json(await admin("/threat-relations"))).items).toEqual([]);
});

test("an assessed relation is saved with its reason, shown apart, audited and removed", async () => {
  const admin = await signIn();
  const body = { from: MISP_ACTOR, to: APT28, type: "same-as", reason: "Same group per CERT-X." };
  expect((await admin("/threat-relations", body)).status).toBe(204);
  expect((await admin("/threat-relations", { ...body, reason: "Reworded." })).status).toBe(204);

  expect((await json(await admin("/threat-relations"))).items).toEqual([
    {
      from: { kind: "actor", ...MISP_ACTOR, name: "Sofacy" },
      to: { kind: "actor", ...APT28, name: "APT28" },
      type: "same-as",
      reason: "Reworded.",
    },
  ]);
  expect((await publicPage(APT28)).relations).toEqual([
    {
      type: "same-as",
      direction: "in",
      claim: "assessed",
      sourceId: "misp-galaxy",
      reason: "Reworded.",
      profile: { kind: "actor", ...MISP_ACTOR, name: "Sofacy" },
    },
  ]);

  const { from, to, type } = body;
  expect((await admin("/threat-relations/remove", { from, to, type })).status).toBe(204);
  expect((await admin("/threat-relations/remove", { from, to, type })).status).toBe(404);
  expect((await publicPage(APT28)).relations).toEqual([]);

  const audit = (await auditOf(await admin("/audit"))).map((a) => [a.action, a.before, a.after]);
  expect(audit).toEqual([
    ["threat-relation.remove", { reason: "Reworded." }, null],
    ["threat-relation.assess", { reason: "Same group per CERT-X." }, { reason: "Reworded." }],
    ["threat-relation.assess", null, { reason: "Same group per CERT-X." }],
  ]);
});

test("assessed relation bodies are validated, and unknown profiles are a 404", async () => {
  const admin = await signIn();
  const good = { from: MISP_ACTOR, to: APT28, type: "same-as", reason: "Why." };
  for (const bad of [
    { ...good, reason: "   " },
    { ...good, type: "Same As" },
    { ...good, to: MISP_ACTOR },
    { ...good, extra: 1 },
    { ...good, from: { sourceId: "mitre-attack", externalId: "<x>" } },
  ]) {
    expect((await admin("/threat-relations", bad)).status).toBe(400);
  }
  const unknown = { ...good, to: { sourceId: "mitre-attack", externalId: "G9999" } };
  expect((await admin("/threat-relations", unknown)).status).toBe(404);
  expect((await json(await admin("/audit"))).items).toEqual([]);
});

test("ATT&CK ID mentions wait in the queue; only confirmed ones show on the profile", async () => {
  const admin = await signIn();
  const queue = async () =>
    (
      (await json(await admin("/review/threat-links"))).items as {
        profile: { externalId: string };
        target: unknown;
      }[]
    ).map((i) => `${i.profile.externalId} ${JSON.stringify(i.target)}`);
  expect(await queue()).toEqual([
    `G0007 {"kind":"bulletin","id":${bulletinId}}`,
    'G0007 {"kind":"advisory","displayId":"CVE-2026-1"}',
    'S0002 {"kind":"advisory","displayId":"CVE-2026-1"}',
  ]);
  expect((await publicPage(APT28)).advisories).toEqual([]);

  const decide = (target: unknown, decision: string, profile = APT28) =>
    admin("/review/threat-links", { profile, target, decision });
  expect((await decide({ kind: "advisory", displayId: "CVE-2026-1" }, "confirmed")).status).toBe(
    204,
  );
  expect((await decide({ kind: "bulletin", id: bulletinId }, "rejected")).status).toBe(204);
  // Not mentioned there, or no such row: nothing is stored.
  expect((await decide({ kind: "advisory", displayId: "CVE-2026-2" }, "confirmed")).status).toBe(
    404,
  );
  expect(
    (await decide({ kind: "advisory", displayId: "CVE-2026-1" }, "confirmed", MISP_ACTOR)).status,
  ).toBe(404);
  expect((await decide({ kind: "bulletin", id: 999 }, "confirmed")).status).toBe(404);

  expect(await queue()).toEqual(['S0002 {"kind":"advisory","displayId":"CVE-2026-1"}']);
  const page = await publicPage(APT28);
  expect(page.advisories).toEqual([{ displayId: "CVE-2026-1", title: "Exploited by APT28" }]);
  expect(page.bulletins).toEqual([]);
  const list = (await (await app().request("/api/threat-profiles")).json()) as {
    items: { externalId: string; advisoryCount: number }[];
  };
  expect(list.items.find((p) => p.externalId === APT28.externalId)?.advisoryCount).toBe(1);

  await decide({ kind: "bulletin", id: bulletinId }, "confirmed");
  expect((await publicPage(APT28)).bulletins).toEqual([
    {
      title: "G0007 targets routers",
      url: "https://blog.example/post-1",
      sourceId: "a-blog",
      publishedAt: "2026-12-10T00:00:00.000Z",
    },
  ]);
  expect((await auditOf(await admin("/audit"))).map((a) => [a.action, a.target])).toEqual([
    ["threat-link.decide", `mitre-attack/G0007 bulletin ${bulletinId}`],
    ["threat-link.decide", `mitre-attack/G0007 bulletin ${bulletinId}`],
    ["threat-link.decide", "mitre-attack/G0007 CVE-2026-1"],
  ]);
});
