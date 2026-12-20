import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { DbHandle } from "@sti/db";
import { loadCatalog } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { aCatalog, aCategory, aProduct, keyword } from "@sti/testing";
import { createApp } from "./create-app.ts";

let handle: DbHandle;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  handle = await createTestDb();
  app = createApp(handle.db);
});
afterAll(() => handle.close());

describe("with an empty Catalog", () => {
  test("the page says how to load one", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("bun run catalog:load");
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
  });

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
    expect(body.categories.map((c) => c.name)).toEqual(["CMS", "Empty category"]);
    expect(body.categories[0]?.products.map((p) => p.name)).toEqual([
      "<script>alert(1)</script>",
      "WordPress",
    ]);
    expect(body.categories[1]?.products).toEqual([]);
    expect(res.headers.get("Cache-Control")).toContain("max-age=60");
  });

  test("GET /api/catalog is rate limited like the rest of /api", async () => {
    const limited = createApp(handle.db, { requestsPerMinute: 1 });
    expect((await limited.request("/api/catalog")).status).toBe(200);
    expect((await limited.request("/api/catalog")).status).toBe(429);
  });

  test("GET / shows the Catalog and escapes catalog text", async () => {
    const page = await (await app.request("/")).text();
    expect(page).toContain("<li>WordPress</li>");
    expect(page).toContain("No Products yet.");
    expect(page).toContain("&lt;script&gt;");
    expect(page).not.toContain("<script>alert(1)</script>");
  });

  test("every response carries strict security headers", async () => {
    const res = await app.request("/");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });
});

describe("errors", () => {
  test("an unknown page is a plain 404", async () => {
    const res = await app.request("/no-such-page");
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found");
  });

  test("a failing database gives a bare 500: JSON under /api, text elsewhere", async () => {
    const broken = await createTestDb();
    const brokenApp = createApp(broken.db);
    await broken.close();
    const quiet = console.error;
    console.error = () => {};
    try {
      const api = await brokenApp.request("/api/categories");
      expect(api.status).toBe(500);
      expect(await api.json()).toEqual({
        error: { code: "internal-error", message: "Internal server error." },
      });
      const page = await brokenApp.request("/");
      expect(page.status).toBe(500);
      expect(await page.text()).toBe("Internal server error");
    } finally {
      console.error = quiet;
    }
  });
});
