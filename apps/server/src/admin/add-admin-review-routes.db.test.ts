import { afterAll, beforeEach, expect, test } from "bun:test";
import { Secret } from "@sti/core";
import {
  acquireSyncLease,
  loadCatalog,
  rebuildAdvisories,
  recordSourceSkips,
  registerSource,
  schema,
  storeSourceRecords,
} from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import type { SyncOutcome } from "@sti/sync";
import {
  aCatalog,
  aCategory,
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
let failToStart = false;
const asked = new Map<string, "waiting" | "running">();
const started: string[] = [];
const syncs = {
  async syncSourceNow(sourceId: string) {
    if (sourceId === "unknown") return undefined;
    if (failToStart) throw new Error("runner unavailable");
    started.push(sourceId);
    const done = new Promise<SyncOutcome>((resolve) => (finishSync = resolve));
    return { queued: asked.get(sourceId) === "waiting", done };
  },
  askedRuns: () => asked,
};

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE admin_sessions, admin_audit, match_decisions, merge_conflicts, sources, advisories, products, categories, rate_limits RESTART IDENTITY CASCADE`,
  );
  time = NOW.getTime();
  started.length = 0;
  failToStart = false;
  asked.clear();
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
  return (path: string, body?: unknown, method = body === undefined ? "GET" : "POST") =>
    site.request(`/api/admin${path}`, {
      method,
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
    "/review/merge-conflicts",
    "/review/source-skips",
    "/review/zero-days",
    "/review/suggestions",
    "/sign-ins",
    "/sign-ins/summary",
  ]) {
    expect((await site.request(`/api/admin${path}`)).status).toBe(401);
  }
  const admin = await signIn(site);
  const sources = await admin("/sources");
  expect(sources.status).toBe(200);
  expect(sources.headers.get("cache-control")).toBe("no-store");
  for (const path of [
    "/sources/osv/sync",
    "/catalog",
    "/review/decisions/undo",
    "/review/zero-days",
    "/review/zero-days/remove",
    "/review/merge-conflicts/resolve",
    "/review/merge-conflicts/dismiss",
    "/review/source-skips/resolve",
    "/review/source-skips/dismiss",
  ]) {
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
  expect(queue.items).toMatchObject([
    {
      advisoryDisplayId: CVE,
      productSlug: "page-builders",
      matchedKeyword: "cross site scripting",
    },
  ]);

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

test("Sync now says when a Source waits for its turn", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  asked.set("osv", "waiting");
  const admin = await signIn();
  expect(await (await admin("/sources/osv/sync", null)).json()).toEqual({ result: "queued" });
  expect(await auditRows(admin)).toMatchObject([{ after: { result: "queued" } }]);
  expect(await (await admin("/sources")).json()).toMatchObject({
    items: [{ queued: true, syncing: false }],
  });
  // Started, but its lease is not taken yet.
  asked.set("osv", "running");
  expect(await (await admin("/sources")).json()).toMatchObject({
    items: [{ queued: false, syncing: true }],
  });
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

test("Sources show when their failures began, and their terms", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  await registerSource(db, { id: "retired", route: "feed" });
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
      queued: false,
      terms: expect.objectContaining({ review: "reviewed", commercial: "allowed" }),
    },
    expect.objectContaining({ id: "retired", terms: null }),
  ]);
});

async function storeTheFixtureAdvisory() {
  const payload = await readAdvisoryFixture(`cve-list-${CVE}.json`);
  await registerSource(db, { id: "cve-list", route: "aggregator" });
  await storeSourceRecords(
    db,
    "cve-list",
    [{ externalId: CVE, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    NOW,
  );
  await rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: NOW });
}

test("the Admin sets a zero-day label only with an https proof, and it shows on the Advisory", async () => {
  await storeTheFixtureAdvisory();
  const site = app();
  const admin = await signIn(site);
  const label = {
    advisoryDisplayId: CVE,
    proofUrl: "https://vendor.example.com/psirt/1",
    statedBy: "Vendor",
    statedOn: "2026-12-20",
  };
  for (const bad of [
    { ...label, proofUrl: "http://vendor.example.com/psirt/1" },
    { ...label, proofUrl: "javascript:alert(1)" },
    { ...label, statedBy: "" },
    { ...label, statedOn: "20 December" },
    { advisoryDisplayId: CVE },
  ]) {
    expect((await admin("/review/zero-days", bad)).status).toBe(400);
  }
  expect(
    (await admin("/review/zero-days", { ...label, advisoryDisplayId: "CVE-2000-1" })).status,
  ).toBe(404);
  expect((await admin("/review/zero-days", label)).status).toBe(204);
  const advisory = (await (await site.request(`/api/advisories/${CVE}`)).json()) as {
    zeroDay: unknown;
  };
  expect(advisory.zeroDay).toEqual({
    proofUrl: label.proofUrl,
    statedBy: "Vendor",
    statedOn: "2026-12-20",
  });
  expect(await (await admin("/review/zero-days")).json()).toEqual({
    items: [{ ...label, labelledAt: new Date(time).toISOString(), shownOn: CVE }],
  });

  expect((await admin("/review/zero-days/remove", { advisoryDisplayId: CVE })).status).toBe(204);
  expect((await admin("/review/zero-days/remove", { advisoryDisplayId: CVE })).status).toBe(404);
  expect(await auditRows(admin)).toMatchObject([
    { action: "zero-day.remove", target: CVE },
    { action: "zero-day.set", target: CVE },
  ]);
});

test("merge conflicts and skipped records are listed for the Admin", async () => {
  await registerSource(db, { id: "cve-list", route: "aggregator" });
  await recordSourceSkips(
    db,
    "cve-list",
    [{ kind: "gap", key: "2026-12-18", reason: "not-published" }],
    NOW,
  );
  await db.insert(schema.mergeConflicts).values({
    key: "CVE-2026-1 CVE-2026-2",
    cveIds: ["CVE-2026-1", "CVE-2026-2"],
    sharedAliases: ["GHSA-aaaa-bbbb-cccc"],
    sourceRecordIds: [1, 2, 3],
    heldBackSourceRecordIds: [3],
    firstDetectedAt: NOW,
    updatedAt: NOW,
  });
  const admin = await signIn();
  expect(await (await admin("/review/merge-conflicts")).json()).toEqual({
    items: [
      {
        key: "CVE-2026-1 CVE-2026-2",
        cveIds: ["CVE-2026-1", "CVE-2026-2"],
        sharedAliases: ["GHSA-aaaa-bbbb-cccc"],
        recordCount: 3,
        heldBackCount: 1,
        firstDetectedAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      },
    ],
  });
  expect(await (await admin("/review/source-skips")).json()).toEqual({
    items: [
      {
        sourceId: "cve-list",
        kind: "gap",
        key: "2026-12-18",
        reason: "not-published",
        firstSeenAt: NOW.toISOString(),
        lastSeenAt: NOW.toISOString(),
      },
    ],
  });
});

test("the Admin resolves or dismisses merge conflicts and skips, each with an audit row", async () => {
  await registerSource(db, { id: "cve-list", route: "aggregator" });
  const skip = { kind: "gap", key: "2026-12-18", reason: "not-published" } as const;
  await recordSourceSkips(db, "cve-list", [skip, { ...skip, key: "2026-12-17" }], NOW);
  const conflict = (key: string) => ({
    key,
    cveIds: key.split(" "),
    sharedAliases: [],
    sourceRecordIds: [],
    heldBackSourceRecordIds: [],
  });
  await db
    .insert(schema.mergeConflicts)
    .values([conflict("CVE-2026-1 CVE-2026-2"), conflict("CVE-2026-3 CVE-2026-4")]);
  const admin = await signIn();
  const list = async (path: string) =>
    ((await (await admin(path)).json()) as { items: { key: string }[] }).items.map((i) => i.key);

  expect(
    (await admin("/review/merge-conflicts/resolve", { key: "CVE-2026-1 CVE-2026-2" })).status,
  ).toBe(204);
  expect(
    (await admin("/review/merge-conflicts/dismiss", { key: "CVE-2026-3 CVE-2026-4" })).status,
  ).toBe(204);
  expect(
    (await admin("/review/merge-conflicts/dismiss", { key: "CVE-2026-3 CVE-2026-4" })).status,
  ).toBe(404);
  expect((await admin("/review/merge-conflicts/resolve", { key: "" })).status).toBe(400);
  expect(await list("/review/merge-conflicts")).toEqual([]);

  const target = { sourceId: "cve-list", kind: "gap" };
  expect(
    (await admin("/review/source-skips/resolve", { ...target, key: "2026-12-18" })).status,
  ).toBe(204);
  expect(
    (await admin("/review/source-skips/dismiss", { ...target, key: "2026-12-17" })).status,
  ).toBe(204);
  expect(
    (await admin("/review/source-skips/resolve", { ...target, key: "2026-12-18" })).status,
  ).toBe(404);
  expect(
    (await admin("/review/source-skips/dismiss", { ...target, kind: "nope", key: "x" })).status,
  ).toBe(400);
  expect(await list("/review/source-skips")).toEqual([]);

  // Skipped again for the same reason it stays hidden; for another reason it shows again.
  await recordSourceSkips(db, "cve-list", [{ ...skip, key: "2026-12-17" }], NOW);
  expect(await list("/review/source-skips")).toEqual([]);
  await recordSourceSkips(
    db,
    "cve-list",
    [{ ...skip, key: "2026-12-17", reason: "fetch-failed" }],
    NOW,
  );
  expect(await list("/review/source-skips")).toEqual(["2026-12-17"]);

  expect(await auditRows(admin)).toMatchObject([
    { action: "source-skip.dismiss", target: "cve-list gap 2026-12-17" },
    { action: "source-skip.resolve", target: "cve-list gap 2026-12-18" },
    { action: "merge-conflict.dismiss", target: "CVE-2026-3 CVE-2026-4" },
    { action: "merge-conflict.resolve", target: "CVE-2026-1 CVE-2026-2" },
  ]);
});

test("the Admin deletes a Product, and a Category only once it is empty", async () => {
  await loadCatalog(
    db,
    aCatalog()
      .withCategory(aCategory().named("Web Servers").withSlug("web-servers"))
      .withProduct(aProduct().named("nginx").withSlug("nginx").inCategories("web-servers"))
      .build(),
  );
  const site = app();
  const admin = await signIn(site);
  const remove = (path: string) => admin(`/catalog/${path}`, null, "DELETE");
  expect(
    (await site.request("/api/admin/catalog/products/nginx", { method: "DELETE" })).status,
  ).toBe(401);
  expect(await (await remove("categories/web-servers")).json()).toEqual({
    result: "invalid",
    problems: ['Category "web-servers" still has Products; move them to another Category first'],
  });
  expect(await (await remove("products/nginx")).json()).toEqual({ result: "deleted" });
  expect((await remove("products/nginx")).status).toBe(404);
  expect((await remove("products/Not%20A%20Slug")).status).toBe(400);
  expect(await (await remove("categories/web-servers")).json()).toEqual({ result: "deleted" });
  expect(await auditRows(admin)).toMatchObject([
    { action: "catalog.delete", target: "category:web-servers" },
    { action: "catalog.delete", target: "product:nginx" },
  ]);
});

test("a Sync that fails to start still leaves its audit row", async () => {
  await registerSource(db, { id: "osv", route: "aggregator" });
  const admin = await signIn();
  failToStart = true;
  expect((await admin("/sources/osv/sync", null)).status).toBe(500);
  expect(await auditRows(admin)).toMatchObject([
    { action: "source.sync", target: "osv", after: { result: "failed-to-start" } },
  ]);
});

test("the audit log pages on the server and filters by action, target and day", async () => {
  const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));
  for (let day = 1; day <= 30; day++) {
    await db.insert(schema.adminAudit).values({
      at: at(day),
      action: day % 3 === 0 ? "catalog.delete" : "catalog.save",
      target: `product:item-${day}`,
      before: null,
      after: { day },
    });
  }
  const admin = await signIn();
  const read = async (query: string) =>
    (await (await admin(`/audit?${query}`)).json()) as {
      total: number;
      items: { target: string }[];
    };
  const first = await read("");
  expect(first.total).toBe(30);
  expect(first.items).toHaveLength(25);
  expect(first.items[0]?.target).toBe("product:item-30");
  const second = await read("offset=25");
  expect(second.items.map((e) => e.target)).toEqual(
    [5, 4, 3, 2, 1].map((d) => `product:item-${d}`),
  );
  expect((await read("action=catalog.delete")).total).toBe(10);
  expect((await read("q=item-1")).total).toBe(11);
  // Both days of the range are included.
  expect((await read("from=2026-12-10&to=2026-12-11")).total).toBe(2);
  for (const bad of ["limit=500", "offset=-1", "action=DROP", "from=2026-13-01", "q="]) {
    expect((await admin(`/audit?${bad}`)).status).toBe(400);
  }
});
