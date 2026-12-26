import { afterAll, beforeEach, expect, test } from "bun:test";
import { Secret } from "@sti/core";
import { readAdminAudit, schema } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { sql } from "drizzle-orm";
import { createApp } from "../create-app.ts";
import { SUGGESTIONS_PER_MINUTE } from "./create-suggestion-routes.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const PASSWORD = "correct horse battery staple";
const passwordHash = new Secret(await Bun.password.hash(PASSWORD, "argon2id"));
let time = new Date("2026-12-24T12:00:00Z").getTime();

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE admin_sessions, admin_audit, suggestions, products, rate_limits RESTART IDENTITY CASCADE`,
  );
  await db.insert(schema.products).values({ slug: "nginx", name: "nginx" });
  time += 120_000; // a fresh rate-limit window for each test
});

const site = createApp(db, {
  websiteDir: "/nonexistent",
  admin: { passwordHash },
  rateLimit: { requestsPerMinute: 1000, now: () => time },
});

const suggestOnce = (body: unknown, contentType = "application/json") =>
  site.request("/api/suggestions", {
    method: "POST",
    headers: { "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/** Each in a new rate-limit window, except in the rate-limit test. */
const suggest = (body: unknown, contentType?: string) => {
  time += 61_000;
  return suggestOnce(body, contentType);
};

async function adminRequest(path: string, body?: unknown) {
  const login = await site.request("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
  const { csrfToken } = (await login.json()) as { csrfToken: string };
  return site.request(`/api/admin${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { cookie, "x-csrf-token": csrfToken, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("a Suggestion is received, never cached, and waits in the Admin's queue", async () => {
  const res = await suggest({ kind: "product", productName: " Acme Router ", details: "a\nb" });
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({ result: "received" });

  const queue = await adminRequest("/review/suggestions");
  const { items } = (await queue.json()) as { items: { id: number; productName: string }[] };
  expect(items).toMatchObject([
    { id: 1, kind: "product", productName: "Acme Router", details: "a\nb" },
  ]);

  expect((await adminRequest("/review/suggestions", { id: 1, decision: "accepted" })).status).toBe(
    204,
  );
  expect((await adminRequest("/review/suggestions", { id: 1, decision: "rejected" })).status).toBe(
    404,
  );
  expect((await readAdminAudit(db, { limit: 100 })).items.map((e) => e.action)).toEqual([
    "suggestion.decide",
  ]);
  expect((await (await adminRequest("/review/suggestions")).json()) as unknown).toEqual({
    items: [],
  });
});

test("the Admin rejects several Suggestions at once", async () => {
  await suggest({ kind: "product", productName: "Acme One" });
  await suggest({ kind: "product", productName: "Acme Two" });
  const { items } = (await (await adminRequest("/review/suggestions")).json()) as {
    items: { id: number }[];
  };
  const reject = await adminRequest("/review/suggestions/reject", { ids: items.map((i) => i.id) });
  expect(await reject.json()).toEqual({ rejected: 2 });
  expect((await adminRequest("/review/suggestions/reject", { ids: [] })).status).toBe(400);
  expect((await (await adminRequest("/review/suggestions")).json()) as unknown).toEqual({
    items: [],
  });
});

test("the queue is Admin-only", async () => {
  expect((await site.request("/api/admin/review/suggestions")).status).toBe(401);
});

test("a tracked Product is linked, a filled spam trap keeps nothing, bad input is refused", async () => {
  expect(await (await suggest({ kind: "product", productName: "NGINX" })).json()).toEqual({
    result: "already-tracked",
    productSlug: "nginx",
  });
  const trap = await suggest({ kind: "product", productName: "Spam", website: "http://x" });
  expect(await trap.json()).toEqual({ result: "received" });

  const missingProduct = await suggest({ kind: "feed", productName: "nginx" });
  expect(missingProduct.status).toBe(400);
  expect(((await missingProduct.json()) as { error: { fields: string[] } }).error.fields).toEqual([
    "productSlug",
  ]);
  const unknown = await suggest({ kind: "correction", productName: "x", productSlug: "missing" });
  expect(((await unknown.json()) as { error: { fields: string[] } }).error.fields).toEqual([
    "productSlug",
  ]);
  for (const bad of [
    { kind: "product", productName: "" },
    { kind: "product", productName: "x".repeat(101) },
    { kind: "product", productName: "a\u0000b" },
    { kind: "product", productName: "nginx\u202Etpircs" },
    { kind: "product", productName: "ok", details: "zero\u200Bwidth" },
    { kind: "product", productName: "ok", details: "x".repeat(2001) },
    { kind: "product", productName: "ok", email: "a@example.com" },
    { kind: "other", productName: "ok" },
  ]) {
    expect((await suggest(bad)).status).toBe(400);
  }
  // A cross-site form can only send a simple content type, which is refused.
  const form = await suggest('{"kind":"product","productName":"Form"}', "text/plain");
  expect(form.status).toBe(400);
  expect(await db.select().from(schema.suggestions)).toEqual([]);
});

test("each client may send only a few Suggestions a minute", async () => {
  for (let i = 0; i < SUGGESTIONS_PER_MINUTE; i++) {
    expect((await suggestOnce({ kind: "product", productName: `p${i}` })).status).toBe(200);
  }
  const limited = await suggestOnce({ kind: "product", productName: "one more" });
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).not.toBeNull();
});
