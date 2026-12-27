import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLogger, type LogEntry } from "@sti/core";
import type { DbHandle } from "@sti/db";
import { acquireSyncLease, loadCatalog, openDb, recordSyncFailure, registerSource } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { aCatalog, aCategory, aProduct, keyword } from "@sti/testing";
import { sql } from "drizzle-orm";
import { RANKED_READS_PER_MINUTE } from "./api/create-api-routes.ts";
import { createApp } from "./create-app.ts";

let handle: DbHandle;
let app: ReturnType<typeof createApp>;
let websiteDir: string;

beforeAll(async () => {
  handle = await createTestDb();
  // A stand-in for apps/web/dist, so these tests do not need a website build.
  websiteDir = await mkdtemp(join(tmpdir(), "sti-website-"));
  await mkdir(join(websiteDir, "assets"));
  await writeFile(join(websiteDir, "index.html"), "<!doctype html><title>Threat Intel</title>");
  await writeFile(join(websiteDir, "assets", "app-abc123.js"), "console.log(1)");
  await writeFile(join(websiteDir, "assets", "big-abc123.js"), "console.log(1);\n".repeat(500));
  await writeFile(join(websiteDir, "favicon.svg"), "<svg/>");
  app = createApp(handle.db, { websiteDir });
}, 30_000); // PGlite open and migrate, slow under a full parallel run
// Rate-limit counts are shared through the database, so each test starts with none.
beforeEach(() => handle.db.execute(sql`TRUNCATE rate_limits`));
afterAll(async () => {
  await handle.close();
  await rm(websiteDir, { recursive: true });
}, 30_000); // PGlite open and migrate, slow under a full parallel run

describe("the website", () => {
  test("every page path gets index.html, re-checked each time", async () => {
    // A Product, Advisory or page that does not exist still gets the website, with a real 404.
    for (const [path, status] of [
      ["/", 200],
      ["/exploited", 200],
      ["/this-week", 200],
      ["/fix-first", 200],
      ["/ecosystems", 200],
      ["/status", 200],
      ["/ecosystems/npm", 404],
      ["/ecosystems/not-an-ecosystem", 404],
      ["/products/php", 404],
      ["/advisories/CVE-2026-00001", 404],
      ["/no-such-page", 404],
    ] as const) {
      const res = await app.request(path);
      expect(res.status).toBe(status);
      expect(res.headers.get("cache-control")).toBe("no-cache");
      expect(await res.text()).toContain("Threat Intel</title>");
    }
  });

  test("hashed assets are served and cached for a year; a missing one is a 404", async () => {
    const asset = await app.request("/assets/app-abc123.js");
    expect(asset.status).toBe(200);
    expect(asset.headers.get("content-type")).toContain("javascript");
    expect(asset.headers.get("cache-control")).toContain("immutable");
    expect((await app.request("/assets/missing.js")).status).toBe(404);
  });

  test("a large answer is gzipped for a browser that accepts it, an Admin answer never", async () => {
    const gzip = { headers: { "Accept-Encoding": "gzip" } };
    const big = await app.request("/assets/big-abc123.js", gzip);
    expect(big.headers.get("content-encoding")).toBe("gzip");
    expect((await app.request("/assets/big-abc123.js")).headers.get("content-encoding")).toBeNull();
    const admin = await app.request("/api/admin/session", gzip);
    expect(admin.headers.get("content-encoding")).toBeNull();
  });

  test("the favicon is served, and /favicon.ico points to it", async () => {
    const icon = await app.request("/favicon.svg");
    expect(icon.status).toBe(200);
    expect(icon.headers.get("content-type")).toContain("svg");
    const ico = await app.request("/favicon.ico");
    expect(ico.status).toBe(301);
    expect(ico.headers.get("location")).toBe("/favicon.svg");
  });

  test("never serves files outside its folder", async () => {
    const res = await app.request("/../package.json");
    expect(await res.text()).not.toContain('"name"');
  });

  test("an unknown /api path is the API's JSON 404, never the website", async () => {
    const res = await app.request("/api/nothing-here");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "not-found" } });
  });

  test("says how to build it when it is not built", async () => {
    const unbuilt = createApp(handle.db, { websiteDir: join(websiteDir, "missing") });
    const res = await unbuilt.request("/");
    expect(res.status).toBe(503);
    expect(await res.text()).toContain("bun run web:build");
  });
});

describe("with a loaded Catalog", () => {
  beforeAll(async () => {
    const cms = aCategory().named("CMS").build();
    const catalog = aCatalog()
      .withCategory(cms, aCategory().named("Empty category"))
      .withProduct(
        aProduct().named("WordPress").inCategories(cms).withIdentifier(keyword("wordpress")),
        aProduct()
          .named("<script>alert(1)</script>")
          .withSlug("script-test")
          .inCategories(cms)
          .withIdentifier(keyword("x")),
      )
      .build();
    await loadCatalog(handle.db, catalog);
  }, 30_000);

  test("GET /health answers ok", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
  });

  test("GET /api/catalog lists Categories with their Products, sorted by name", async () => {
    const res = await app.request("/api/catalog");
    const body = (await res.json()) as {
      categories: { name: string; products: { name: string }[] }[];
    };
    // An empty Category is loaded inactive, so it is left out.
    expect(body.categories.map((c) => c.name)).toEqual(["CMS"]);
    expect(body.categories[0]?.products.map((p) => p.name)).toEqual([
      "<script>alert(1)</script>",
      "WordPress",
    ]);
    expect(res.headers.get("Cache-Control")).toContain("max-age=60");
  });

  test("GET /api/catalog is rate limited like the rest of /api", async () => {
    const limited = createApp(handle.db, { rateLimit: { requestsPerMinute: 1 } });
    expect((await limited.request("/api/catalog")).status).toBe(200);
    expect((await limited.request("/api/catalog")).status).toBe(429);
  });

  test("search and Fix this first share a lower limit of their own", async () => {
    for (let i = 0; i < RANKED_READS_PER_MINUTE; i++) {
      const path = i % 2 === 0 ? "/api/search?q=php" : "/api/fix-first?product=php";
      expect((await app.request(path)).status).toBe(200);
    }
    expect((await app.request("/api/search?q=php")).status).toBe(429);
    expect((await app.request("/api/fix-first?product=php")).status).toBe(429);
    expect((await app.request("/api/advisories")).status).toBe(200);
  });

  test("feeds count apart from pages, with five times their limit", async () => {
    const limited = createApp(handle.db, { websiteDir, rateLimit: { requestsPerMinute: 1 } });
    for (let i = 0; i < 5; i++) {
      expect((await limited.request("/feeds/products/nope.atom")).status).toBe(404);
    }
    expect((await limited.request("/feeds/products/nope.atom")).status).toBe(429);
  });

  test("pages that read the database for their <head> are rate limited per IP", async () => {
    const limited = createApp(handle.db, { websiteDir, rateLimit: { requestsPerMinute: 1 } });
    expect((await limited.request("/products/wordpress")).status).toBe(200);
    expect((await limited.request("/advisories/CVE-2026-00001")).status).toBe(429);
    expect((await limited.request("/about")).status).toBe(200);
  });

  test("GET /health only asks whether the database answers, and reads no table", async () => {
    const empty = await openDb({ kind: "pglite" });
    const res = await createApp(empty.db, { websiteDir }).request("/health");
    await empty.close();
    expect(res.status).toBe(200);
  });

  test("the Admin API uses its own database handle, the public API the Visitors'", async () => {
    const closed = await createTestDb();
    await closed.close();
    const split = createApp(closed.db, { adminDb: handle.db, websiteDir });
    const login = await split.request("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "a wrong password" }),
    });
    expect(login.status).toBe(401);
    expect((await split.request("/api/catalog")).status).toBe(500);
  });

  test("GET /health/sync is healthy with nothing synced yet", async () => {
    const res = await app.request("/health/sync");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ healthy: true, freshness: "unknown", failingOverADay: [] });
  });

  test("GET /health/sync answers 503 for a Source failing over a day, but not for a dead news feed", async () => {
    const fail = async (id: string) => {
      const longAgo = new Date(Date.now() - 48 * 60 * 60_000);
      await registerSource(handle.db, { id, route: "aggregator" });
      await acquireSyncLease(handle.db, id, "t", longAgo, 60_000);
      await recordSyncFailure(handle.db, {
        sourceId: id,
        token: "t",
        error: "HTTP 404",
        now: longAgo,
      });
    };
    try {
      await fail("feed:https://gone.example/rss");
      expect((await app.request("/health/sync")).status).toBe(200);
      await fail("cisa-kev");
      const res = await app.request("/health/sync");
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ healthy: false, failingOverADay: ["cisa-kev"] });
    } finally {
      await handle.db.execute(sql`TRUNCATE sources CASCADE`);
    }
  });

  test("every response carries strict security headers", async () => {
    const res = await app.request("/");
    const csp = res.headers.get("content-security-policy");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("referrer-policy")).toBe("same-origin");
    expect(res.headers.get("permissions-policy")).toContain("camera=()");
    expect(res.headers.get("permissions-policy")).toContain("geolocation=()");
  });

  test("an Admin path reached only by percent-decoding or in other letter case is a 404", async () => {
    for (const path of [
      "/api/%61dmin/session",
      "/api/admi%6E",
      "/%61dmin/matches",
      "/API/admin/session",
      "/api/Admin/session",
      "/ADMIN/matches",
    ]) {
      expect((await app.request(path)).status).toBe(404);
    }
    // Spelled out, the Admin API answers as usual: signed out, a 401.
    expect((await app.request("/api/admin/session")).status).toBe(401);
    expect((await app.request("/api/./admin/session")).status).toBe(401);
  });
});

describe("errors", () => {
  test("a failing database gives a bare 500: JSON under /api, text elsewhere", async () => {
    const broken = await createTestDb();
    const errors: LogEntry[] = [];
    const logger = createLogger({ write: () => {}, onError: (entry) => errors.push(entry) });
    const brokenApp = createApp(broken.db, { websiteDir, logger });
    await broken.close();
    const api = await brokenApp.request("/api/categories");
    expect(api.status).toBe(500);
    expect(await api.json()).toEqual({
      error: { code: "internal-error", message: "Internal server error." },
    });
    const page = await brokenApp.request("/health");
    expect(page.status).toBe(500);
    expect(await page.text()).toBe("Internal server error");
    // A website page still loads, with a generic noindex <head>.
    const product = await brokenApp.request("/products/php");
    expect(product.status).toBe(200);
    expect(await product.text()).toContain('<meta name="robots" content="noindex" />');
    // Each failure is logged at error level with its stack, for error reporting.
    expect(errors.map((e) => e.message)).toContain("Request failed");
    expect(errors.find((e) => e.message === "Request failed")?.fields["error"]).toHaveProperty(
      "stack",
    );
  });
});
