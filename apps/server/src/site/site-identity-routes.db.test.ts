import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Secret } from "@sti/core";
import { createTestDb } from "@sti/db/testing";
import { sql } from "drizzle-orm";
import { createApp } from "../create-app.ts";
import type { SiteIdentityFromEnv } from "./site-identity-store.ts";

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const PASSWORD = "correct horse battery staple";
const passwordHash = new Secret(await Bun.password.hash(PASSWORD, "argon2id"));
const NOW = new Date("2026-12-24T12:00:00Z");
const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>',
);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

let websiteDir: string;
beforeAll(async () => {
  websiteDir = await mkdtemp(join(tmpdir(), "sti-website-"));
  await writeFile(
    join(websiteDir, "index.html"),
    '<!doctype html><head><link rel="icon" type="image/svg+xml" href="/favicon.svg" /><title>Threat Intel</title></head>',
  );
});
beforeEach(() => db.execute(sql`TRUNCATE admin_sessions, admin_audit, site_settings, rate_limits`));

const app = (siteIdentity: SiteIdentityFromEnv = {}) =>
  createApp(db, {
    websiteDir,
    admin: { passwordHash },
    rateLimit: { requestsPerMinute: 1000, now: () => NOW.getTime() },
    siteIdentity,
  });

/** Signs in; returns a function that sends the cookie and the CSRF token. */
async function signIn(site: ReturnType<typeof app>) {
  const res = await site.request("/api/admin/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
  const { csrfToken } = (await res.json()) as { csrfToken: string };
  return (path: string, method = "GET", body?: unknown) =>
    site.request(`/api/admin/site-settings${path}`, {
      method,
      headers: {
        cookie,
        "x-csrf-token": csrfToken,
        "content-type":
          body instanceof Uint8Array ? "application/octet-stream" : "application/json",
      },
      ...(body === undefined
        ? {}
        : { body: body instanceof Uint8Array ? body : JSON.stringify(body) }),
    });
}
const shownName = async (site: ReturnType<typeof app>) =>
  ((await (await site.request("/api/site")).json()) as { name: string }).name;

test("a visitor who is not the Admin cannot change the name or logo", async () => {
  const site = app();
  const name = await site.request("/api/admin/site-settings/name", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Mine" }),
  });
  expect(name.status).toBe(401);
  const logo = await site.request("/api/admin/site-settings/logo", { method: "DELETE" });
  expect(logo.status).toBe(401);
  expect(await shownName(site)).toBe("Threat Intel");
});

test("the Admin's name shows in /api/site, page titles and share tags, and resets", async () => {
  const site = app();
  const admin = await signIn(site);
  expect((await admin("/name", "PUT", { name: "  Acme <b>Intel</b>  " })).status).toBe(200);
  expect(await shownName(site)).toBe("Acme <b>Intel</b>");
  // The browser must ask again, or the header keeps the old name after a save.
  expect((await site.request("/api/site")).headers.get("cache-control")).toBe("no-cache");
  const html = await (await site.request("/")).text();
  expect(html).toContain(
    "<title>Latest security advisories | Acme &lt;b&gt;Intel&lt;/b&gt;</title>",
  );
  expect(html).toContain(
    '<meta property="og:site_name" content="Acme &lt;b&gt;Intel&lt;/b&gt;" />',
  );
  expect((await admin("/name", "PUT", { name: null })).status).toBe(200);
  expect(await shownName(site)).toBe("Threat Intel");
  expect((await admin("/name", "PUT", { name: "x".repeat(61) })).status).toBe(400);
  expect((await admin("/name", "PUT", { name: "   " })).status).toBe(400);
});

test("a logo is checked by its bytes, served safely with a cache-busting URL, and resets", async () => {
  const site = app();
  const admin = await signIn(site);
  const evil = new TextEncoder().encode("<svg><script>alert(1)</script></svg>");
  expect((await admin("/logo", "PUT", evil)).status).toBe(400);
  expect((await admin("/logo", "PUT", new TextEncoder().encode("GIF89a"))).status).toBe(400);
  expect((await admin("/logo", "PUT", new Uint8Array(256 * 1024 + 1))).status).toBe(400);

  expect((await admin("/logo", "PUT", SVG)).status).toBe(200);
  const { logoUrl } = (await (await site.request("/api/site")).json()) as { logoUrl: string };
  expect(logoUrl).toMatch(/^\/api\/site\/logo\?v=[0-9a-f]{16}$/);
  const logo = await site.request(logoUrl);
  expect(logo.headers.get("content-type")).toBe("image/svg+xml");
  expect(logo.headers.get("x-content-type-options")).toBe("nosniff");
  expect(logo.headers.get("content-security-policy")).toContain("sandbox");
  expect(logo.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(logo.headers.get("cache-control")).toContain("immutable");
  expect(new Uint8Array(await logo.arrayBuffer())).toEqual(SVG);
  // The tab icon follows it.
  expect(await (await site.request("/")).text()).toContain(
    `<link rel="icon" type="image/svg+xml" href="${logoUrl}" />`,
  );

  expect((await admin("/logo", "DELETE")).status).toBe(200);
  expect((await site.request("/api/site/logo")).status).toBe(404);
});

test("every site-settings write leaves an audit row, without the logo's bytes", async () => {
  const site = app();
  const admin = await signIn(site);
  await admin("/name", "PUT", { name: "Acme Intel" });
  await admin("/logo", "PUT", SVG);
  await admin("/logo", "DELETE");
  const audit = await admin("/../audit?limit=10");
  const { items } = (await audit.json()) as {
    items: { action: string; target: string; before: unknown; after: unknown }[];
  };
  expect(items.map((e) => [e.action, e.target, e.before, e.after])).toEqual([
    ["site.logo", "site", null, null],
    ["site.logo", "site", null, { type: "image/svg+xml", bytes: SVG.length }],
    ["site.name", "site", null, "Acme Intel"],
  ]);
});

test("env beats the Admin's setting, which beats the default; env locks the field", async () => {
  // The Admin's setting first, with no env.
  const plain = app();
  await (await signIn(plain))("/name", "PUT", { name: "Admin Name" });
  expect(await shownName(plain)).toBe("Admin Name");

  const site = app({ name: "Env Name", logo: { type: "image/png", bytes: PNG } });
  expect(await shownName(site)).toBe("Env Name");
  const admin = await signIn(site);
  const settings = (await (await admin("")).json()) as Record<string, unknown>;
  expect(settings).toMatchObject({ name: "Admin Name", nameFromEnv: true, logoFromEnv: true });

  const write = await admin("/name", "PUT", { name: "Other" });
  expect(write.status).toBe(409);
  expect(((await write.json()) as { error: { code: string } }).error.code).toBe("locked");
  expect((await admin("/logo", "PUT", SVG)).status).toBe(409);
  expect((await admin("/logo", "DELETE")).status).toBe(409);
  const logo = await site.request("/api/site/logo");
  expect(logo.headers.get("content-type")).toBe("image/png");

  // No env and no Admin setting: the default.
  await db.execute(sql`TRUNCATE site_settings`);
  expect(await shownName(app())).toBe("Threat Intel");
});
