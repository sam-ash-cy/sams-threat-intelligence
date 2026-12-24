import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  countSitemapPages,
  type DbHandle,
  loadCatalog,
  readSitemapUrls,
  registerSource,
  schema,
} from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { aCatalog, aCategory, aProduct, aVendor, keyword } from "@sti/testing";
import { eq } from "drizzle-orm";
import { createApp } from "../create-app.ts";

let handle: DbHandle;
let websiteDir: string;
let app: ReturnType<typeof createApp>;
let launched: ReturnType<typeof createApp>;

const INDEX_HTML = `<!doctype html><html><head><meta charset="UTF-8" /><title>Threat Intel</title></head><body><div id="root"></div></body></html>`;

beforeAll(async () => {
  handle = await createTestDb();
  websiteDir = await mkdtemp(join(tmpdir(), "sti-seo-"));
  await writeFile(join(websiteDir, "index.html"), INDEX_HTML);
  const cms = aCategory().named("CMS").describedAs("Content management systems.").build();
  const vendor = aVendor().named("Automattic").build();
  await loadCatalog(
    handle.db,
    aCatalog()
      .withVendor(vendor)
      .withCategory(cms, aCategory().named("Shells"))
      .withProduct(
        aProduct()
          .named("WordPress")
          .byVendor(vendor)
          .inCategories(cms)
          .withIdentifier(keyword("wordpress")),
        aProduct()
          .named(`</script><script>alert("x")</script>`)
          .withSlug("script-test")
          .inCategories(cms)
          .withIdentifier(keyword("x")),
      )
      .build(),
  );
  await handle.db
    .update(schema.categories)
    .set({ seoTitle: "CMS vulnerabilities & fixes", seoDescription: "Every CMS advisory." })
    .where(eq(schema.categories.slug, "cms"));
  // The import keeps empty Categories inactive; an Admin edit could still leave one active.
  await handle.db
    .update(schema.categories)
    .set({ active: true })
    .where(eq(schema.categories.slug, "shells"));
  const [advisory] = await handle.db
    .insert(schema.advisories)
    .values({
      displayId: "CVE-2026-0001",
      title: "Stored XSS in WordPress",
      description: "A long description. ".repeat(20),
      publishedAt: new Date("2026-01-02T00:00:00Z"),
    })
    .returning({ id: schema.advisories.id });
  await handle.db
    .insert(schema.aliases)
    .values({ alias: "GHSA-aaaa-bbbb-cccc", advisoryId: advisory?.id ?? 0, kind: "GHSA" });
  await registerSource(handle.db, { id: "mitre-attack", route: "dataset" });
  await registerSource(handle.db, { id: "misp-galaxy", route: "dataset" });
  await handle.db.insert(schema.threatProfiles).values([
    {
      kind: "actor",
      sourceId: "mitre-attack",
      externalId: "G0007",
      name: "APT28",
      description:
        "[APT28](https://attack.mitre.org/groups/G0007) is a threat group. (Citation: Crowdstrike DNC June 2016)",
      sourceModifiedAt: new Date("2026-03-04T00:00:00Z"),
    },
    { kind: "tool", sourceId: "misp-galaxy", externalId: "a-1", name: "Mimikatz", description: "" },
  ]);
  app = createApp(handle.db, { websiteDir });
  launched = createApp(handle.db, {
    websiteDir,
    searchEngines: { siteUrl: "https://example.org", indexing: true },
  });
});
afterAll(async () => {
  await handle.close();
  await rm(websiteDir, { recursive: true });
});

const page = async (target: ReturnType<typeof createApp>, path: string) => {
  const res = await target.request(path);
  return { res, html: await res.text() };
};

describe("the server-rendered <head> (ADR-0050)", () => {
  test("a Product page has its title, description, canonical URL, Open Graph and JSON-LD", async () => {
    const { html } = await page(launched, "/products/wordpress/?tab=fixes");
    expect(html).toContain("<title>WordPress by Automattic | Threat Intel</title>");
    expect(html).toContain(
      '<link rel="canonical" href="https://example.org/products/wordpress" />',
    );
    expect(html).toContain(
      '<meta property="og:title" content="WordPress by Automattic | Threat Intel" />',
    );
    expect(html).toContain('"@type":"Product"');
    expect(html).toContain('"brand":{"@type":"Organization","name":"Automattic"}');
    expect(html).not.toContain("noindex");
    expect(html).toContain('<div id="root"></div>');
  });

  test("Product and /exploited pages point at their Atom feeds", async () => {
    const product = (await page(launched, "/products/wordpress")).html;
    expect(product).toMatch(
      /rel="alternate" type="application\/atom\+xml"[^>]*\/feeds\/products\/wordpress\.atom/,
    );
    const exploited = (await page(launched, "/exploited")).html;
    expect(exploited).toMatch(
      /rel="alternate" type="application\/atom\+xml"[^>]*\/feeds\/exploited\.atom/,
    );
  });

  test("escapes every value, and JSON-LD can never close its script tag (ADR-0022)", async () => {
    const { html } = await page(launched, "/products/script-test");
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;/script&gt;&lt;script&gt;alert(&quot;x&quot;)");
    const ld = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(ld).not.toContain("<");
    expect(JSON.parse(ld).name).toBe(`</script><script>alert("x")</script>`);
  });

  test("a Category uses its SEO fields; an empty one is noindex", async () => {
    const { html } = await page(launched, "/categories/cms");
    expect(html).toContain("<title>CMS vulnerabilities &amp; fixes</title>");
    expect(html).toContain('<meta name="description" content="Every CMS advisory." />');
    expect(html).toContain('"@type":"CollectionPage"');
    expect(html).not.toContain("noindex");
    expect((await page(launched, "/categories/shells")).html).toContain(
      '<meta name="robots" content="noindex" />',
    );
  });

  test("an Advisory opened by an Alias is canonical at its display ID, with a short description", async () => {
    const { html } = await page(launched, "/advisories/GHSA-aaaa-bbbb-cccc");
    expect(html).toContain("<title>CVE-2026-0001: Stored XSS in WordPress | Threat Intel</title>");
    expect(html).toContain('href="https://example.org/advisories/CVE-2026-0001"');
    expect(html).toContain('"@type":"TechArticle"');
    expect(html).toContain('"datePublished":"2026-01-02T00:00:00.000Z"');
    const description = /name="description" content="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith("…")).toBe(true);
  });

  test("a threat profile page has plain words in its description; a missing one is noindex", async () => {
    const { html } = await page(launched, "/threat-profiles/mitre-attack/G0007");
    expect(html).toContain("<title>APT28 (Threat actor) | Threat Intel</title>");
    expect(html).toContain('<meta name="description" content="APT28 is a threat group." />');
    expect(html).toContain(
      '<link rel="canonical" href="https://example.org/threat-profiles/mitre-attack/G0007" />',
    );
    expect(html).not.toContain("noindex");
    expect((await page(launched, "/threat-profiles/misp-galaxy/a-1")).html).toContain(
      "Tool Mimikatz: aliases",
    );
    for (const path of ["/threat-profiles/mitre-attack/G9999", "/threat-profiles/x/y/z"]) {
      expect((await page(launched, path)).html).toContain(
        '<meta name="robots" content="noindex" />',
      );
    }
    expect((await page(launched, "/threat-profiles")).html).not.toContain("noindex");
  });

  test("search, Following, Admin, unknown pages and missing Products are noindex", async () => {
    for (const path of ["/search?q=php", "/following", "/admin", "/nothing", "/products/missing"]) {
      expect((await page(launched, path)).html).toContain(
        '<meta name="robots" content="noindex" />',
      );
    }
    expect((await launched.request("/admin")).headers.get("x-robots-tag")).toBe("noindex");
    expect((await launched.request("/api/categories")).headers.get("x-robots-tag")).toBe("noindex");
    expect((await launched.request("/")).headers.get("x-robots-tag")).toBeNull();
  });

  test("before the launch every page is noindex, / included", async () => {
    const { res, html } = await page(app, "/");
    expect(html).toContain("<title>Latest security advisories | Threat Intel</title>");
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect((await page(app, "/products/wordpress")).html).toContain("noindex");
  });
});

describe("robots.txt and sitemaps (ADR-0050)", () => {
  test("robots.txt disallows everything until the launch, then points at the sitemap", async () => {
    expect(await (await app.request("/robots.txt")).text()).toBe("User-agent: *\nDisallow: /\n");
    const live = await (await launched.request("/robots.txt")).text();
    expect(live).toContain("Disallow: /api/");
    expect(live).toContain("Sitemap: https://example.org/sitemap.xml");
  });

  test("the index lists one sitemap per kind; each lists its pages with lastmod", async () => {
    const index = await (await launched.request("/sitemap.xml")).text();
    expect(index).toContain("<sitemapindex");
    for (const file of [
      "pages-1",
      "products-1",
      "vendors-1",
      "categories-1",
      "advisories-1",
      "threat-profiles-1",
    ]) {
      expect(index).toContain(`<loc>https://example.org/sitemaps/${file}.xml</loc>`);
    }
    const products = await launched.request("/sitemaps/products-1.xml");
    expect(products.headers.get("content-type")).toContain("application/xml");
    const xml = await products.text();
    expect(xml).toContain("<loc>https://example.org/products/wordpress</loc><lastmod>");
    // Empty Categories stay out.
    const categories = await (await launched.request("/sitemaps/categories-1.xml")).text();
    expect(categories).toContain("/categories/cms<");
    expect(categories).not.toContain("/categories/shells<");
    const advisories = await (await launched.request("/sitemaps/advisories-1.xml")).text();
    expect(advisories).toContain("<loc>https://example.org/advisories/CVE-2026-0001</loc>");
    const profiles = await (await launched.request("/sitemaps/threat-profiles-1.xml")).text();
    expect(profiles).toContain(
      "<loc>https://example.org/threat-profiles/mitre-attack/G0007</loc><lastmod>2026-03-04T00:00:00.000Z</lastmod>",
    );
    // No modified time from the Source, so no lastmod.
    expect(profiles).toContain(
      "<url><loc>https://example.org/threat-profiles/misp-galaxy/a-1</loc></url>",
    );
    expect(await (await launched.request("/sitemaps/pages-1.xml")).text()).toContain(
      "<loc>https://example.org/about</loc>",
    );
  });

  test("only listed sitemap pages exist", async () => {
    for (const path of ["/sitemaps/products-2.xml", "/sitemaps/users-1.xml", "/sitemaps/x.xml"]) {
      expect((await launched.request(path)).status).toBe(404);
    }
  });

  test("sitemaps are paged", async () => {
    expect((await countSitemapPages(handle.db, 1)).products).toBe(2);
    const second = await readSitemapUrls(handle.db, "products", 2, 1);
    expect(second.map((r) => r.key)).toEqual(["script-test"]);
  });
});
