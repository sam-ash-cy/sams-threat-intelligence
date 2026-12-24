import { afterAll, beforeEach, expect, test } from "bun:test";
import { Secret } from "@sti/core";
import {
  acquireSyncLease,
  loadCatalog,
  rebuildAdvisories,
  registerSource,
  storeSourceRecords,
} from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import type { SyncOutcome } from "@sti/sync";
import {
  aCatalog,
  aProduct,
  fixtureAdvisoryDraftReaders,
  keyword,
  readAdvisoryFixture,
} from "@sti/testing";
import { sql } from "drizzle-orm";
import { createApp } from "../create-app.ts";
import { SYNC_NOW_PER_SESSION_PER_HOUR } from "./add-admin-review-routes.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const PASSWORD = "correct horse battery staple";
const passwordHash = new Secret(await Bun.password.hash(PASSWORD, "argon2id"));
const NOW = new Date("2026-12-19T12:00:00Z");
const CVE = "CVE-2026-10003";

let time = NOW.getTime();
let finishSync: (outcome: SyncOutcome) => void = () => {};
const started: string[] = [];
const syncs = {
  async syncSourceNow(sourceId: string) {
    if (sourceId === "unknown") return undefined;
    started.push(sourceId);
    return { done: new Promise<SyncOutcome>((resolve) => (finishSync = resolve)) };
  },
};

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE admin_sessions, admin_audit, match_decisions, sources, advisories, products, categories, rate_limits RESTART IDENTITY CASCADE`,
  );
  time = NOW.getTime();
  started.length = 0;
});

const app = () =>
  createApp(db, {
    websiteDir: "/nonexistent",
    admin: { passwordHash, syncs },
    rateLimit: { requestsPerMinute: 1000, now: () => time },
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
  return (path: string, body?: unknown) =>
    site.request(`/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        cookie,
        "x-csrf-token": csrfToken,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined || body === null ? {} : { body: JSON.stringify(body) }),
    });
}

const auditRows = async (admin: Awaited<ReturnType<typeof signIn>>) =>
  ((await (await admin("/audit")).json()) as { items: unknown[] }).items;

test("every review route is Admin-only, and writes need the CSRF token", async () => {
  const site = app();
  for (const path of [
    "/review/matches",
    "/review/decisions",
    "/sources",
    "/audit",
    "/catalog/products/nginx",
  ]) {
    expect((await site.request(`/api/admin${path}`)).status).toBe(401);
  }
  const admin = await signIn(site);
  const sources = await admin("/sources");
  expect(sources.status).toBe(200);
  expect(sources.headers.get("cache-control")).toBe("no-store");
  for (const path of ["/sources/osv/sync", "/catalog", "/review/decisions/undo"]) {
    expect((await site.request(`/api/admin${path}`, { method: "POST" })).status).toBe(401);
  }
});

test("the Admin confirms a possible Match from the review queue, and it is audited", async () => {
  await loadCatalog(
    db,
    aCatalog()
      .withProduct(
        aProduct().named("Page builders").withIdentifier(keyword("cross-site scripting")),
      )
      .build(),
  );
  const payload = await readAdvisoryFixture(`cve-list-${CVE}.json`);
  await registerSource(db, { id: "cve-list", route: "aggregator" });
  await storeSourceRecords(
    db,
    "cve-list",
    [{ externalId: CVE, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    NOW,
  );
  await rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: NOW });

  const admin = await signIn();
  const queue = (await (await admin("/review/matches")).json()) as { items: unknown[] };
  expect(queue.items).toMatchObject([{ advisoryDisplayId: CVE, productSlug: "page-builders" }]);

  const decision = { advisoryDisplayId: CVE, productSlug: "page-builders", decision: "confirmed" };
  expect((await admin("/review/matches", { ...decision, extra: 1 })).status).toBe(400);
  expect((await admin("/review/matches", decision)).status).toBe(204);
  expect((await admin("/review/matches", decision)).status).toBe(404);
  expect(((await (await admin("/review/matches")).json()) as { items: unknown[] }).items).toEqual(
    [],
  );
  expect(await auditRows(admin)).toEqual([
    {
      id: 1,
      at: NOW.toISOString(),
      action: "match.decide",
      target: `${CVE} page-builders`,
      before: { tier: "possible" },
      after: { decision: "confirmed" },
    },
  ]);

  // Undone, the Match is back in the queue after the next rebuild.
  const decisions = (await (await admin("/review/decisions")).json()) as { items: unknown[] };
  expect(decisions.items).toMatchObject([{ productSlug: "page-builders", decision: "confirmed" }]);
  const pair = { advisoryDisplayId: CVE, productSlug: "page-builders" };
  expect((await admin("/review/decisions/undo", pair)).status).toBe(204);
  expect((await admin("/review/decisions/undo", pair)).status).toBe(404);
  await rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: NOW });
  expect(((await (await admin("/review/matches")).json()) as { items: unknown[] }).items).toEqual([
    expect.objectContaining(pair),
  ]);
  expect(await auditRows(admin)).toMatchObject([
    { action: "match.undo" },
    { action: "match.decide" },
  ]);
});

test("the Catalog editor reads an entry, saves it through the importer's checks, and audits it", async () => {
  await loadCatalog(
    db,
    aCatalog().withProduct(aProduct().named("nginx").withSlug("nginx")).build(),
  );
  const admin = await signIn();
  expect((await admin("/catalog/products/no-such")).status).toBe(404);
  expect((await admin("/catalog/products/Not%20A%20Slug")).status).toBe(400);
  const { yaml } = (await (await admin("/catalog/products/nginx")).json()) as { yaml: string };

  const renamed = yaml.replace("name: nginx", "name: NGINX");
  expect(await (await admin("/catalog", { yaml: renamed })).json()).toEqual({
    result: "saved",
    products: ["nginx"],
    categories: [],
  });
  const refused = (await (
    await admin("/catalog", { yaml: "categories: [{ name: A, parents: [{ name: missing }] }]" })
  ).json()) as { result: string; problems: string[] };
  expect(refused.result).toBe("invalid");
  expect(refused.problems[0]).toContain("missing");
  expect(await auditRows(admin)).toMatchObject([
    { action: "catalog.save", target: "product:nginx" },
  ]);

  // A large edit fits the editor's body limit; the rest of the Admin API keeps its small one.
  const large = `${renamed}\n# ${"x".repeat(20_000)}\n`;
  expect((await admin("/catalog", { yaml: large })).status).toBe(200);
  expect((await admin("/review/matches", { padding: "x".repeat(20_000) })).status).toBe(400);

  const preview = await admin("/catalog/preview", {
    yaml: "categories: [{ name: Critical, kind: advisory-filter, filter: { severity: [critical] } }]",
  });
  expect(await preview.json()).toEqual({
    result: "valid",
    filters: [{ slug: "critical", advisoryCount: 0 }],
  });
});

test("Sync now starts at once, logs the outcome later, and is rate-limited", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  await registerSource(db, { id: "nvd", route: "keyed" });
  const admin = await signIn();

  const press = await admin("/sources/osv/sync", null);
  expect(await press.json()).toEqual({ result: "started" });
  expect(started).toEqual(["osv"]);
  expect(await auditRows(admin)).toMatchObject([
    { action: "source.sync", target: "osv", after: { result: "started" } },
  ]);
  finishSync({
    sourceId: "osv",
    result: "succeeded",
    records: { inserted: 1, updated: 0, unchanged: 0 },
    requests: 1,
  });
  await Bun.sleep(50);
  expect(await auditRows(admin)).toMatchObject([{ after: { result: "succeeded" } }]);

  // A second press within the minute fetches nothing.
  const again = await admin("/sources/osv/sync", null);
  expect(again.status).toBe(429);
  expect(started).toEqual(["osv"]);

  // A Sync already holding the lease: answered, logged, nothing started.
  await acquireSyncLease(db, "nvd", "scheduled", NOW, 60_000);
  expect(await (await admin("/sources/nvd/sync", null)).json()).toEqual({
    result: "already-running",
  });
  expect(started).toEqual(["osv"]);

  expect((await admin("/sources/unknown/sync", null)).status).toBe(404);
  // A feed Source's ID holds slashes; the page sends it encoded.
  const feed = await admin(
    `/sources/${encodeURIComponent("feed:www.php.net/feed.atom")}/sync`,
    null,
  );
  expect(await feed.json()).toEqual({ result: "started" });
  expect(started).toEqual(["osv", "feed:www.php.net/feed.atom"]);
  expect((await admin("/sources/not%20an%20id/sync", null)).status).toBe(400);

  // The minute passed: the same Source may start again.
  time += 61_000;
  expect(await (await admin("/sources/osv/sync", null)).json()).toEqual({ result: "started" });
});

test("presses sent together start one Sync of a Source", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  const admin = await signIn();
  const answers = await Promise.all([
    admin("/sources/osv/sync", null),
    admin("/sources/osv/sync", null),
  ]);
  expect(answers.map((r) => r.status).sort()).toEqual([200, 429]);
  expect(started).toEqual(["osv"]);
});

test("Sync now caps the presses of one session", async () => {
  const admin = await signIn();
  for (let i = 0; i < SYNC_NOW_PER_SESSION_PER_HOUR; i += 1) {
    await registerSource(db, { id: `s${i}`, route: "aggregator" });
    expect((await admin(`/sources/s${i}/sync`, null)).status).toBe(200);
  }
  expect((await admin("/sources/s0b/sync", null)).status).toBe(429);
});

test("Sources show when their failures began", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  await db.execute(
    sql`UPDATE sync_cursors SET status = 'failing', failing_since = ${NOW.toISOString()}::timestamptz`,
  );
  const admin = await signIn();
  const body = (await (await admin("/sources")).json()) as { items: unknown[] };
  expect(body.items).toEqual([
    {
      id: "osv",
      route: "aggregator",
      status: "failing",
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      failingSince: NOW.toISOString(),
      syncing: false,
    },
  ]);
});
