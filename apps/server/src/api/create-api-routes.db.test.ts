import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  type AdvisoryListResponse,
  type AdvisoryPageResponse,
  type ApiError,
  type BulletinListResponse,
  type CategoryListResponse,
  type CategoryPageResponse,
  CISA_KEV_CATALOG_LIST_ID,
  feedSourceId,
  fixFirstResponseSchema,
  type ProductFixesResponse,
  type ProductPageResponse,
  type Route,
  type SearchResponse,
  statsResponseSchema,
  type VendorPageResponse,
} from "@sti/core";
import {
  acquireSyncLease,
  loadCatalog,
  parseCatalogYaml,
  readAdvisoryList,
  readCatalogFile,
  rebuildAdvisories,
  recordSyncFailure,
  recordSyncNeedsKey,
  registerSource,
  schema,
  storeSourceRecords,
} from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { fixtureAdvisoryDraftReaders, readAdvisoryFixture } from "@sti/testing";
import { eq, inArray } from "drizzle-orm";
import { createApp } from "../create-app.ts";
import { CSV_EXPORTS_PER_MINUTE } from "./create-api-routes.ts";

const handle = await createTestDb();
const db = handle.db;
// A new site for each test: a list one test reads is kept a minute, and the next may change it.
let app = createApp(db);
beforeEach(() => {
  app = createApp(db);
});
afterAll(() => handle.close());

const NOW = new Date("2026-12-19T12:00:00Z");
const STARTER = `${import.meta.dir}/../../../../catalog/starter.yaml`;
const ROUTES: Record<string, Route> = {
  nvd: "keyed",
  "github-advisories": "keyed",
  "cisa-kev": "feed",
};

async function store(sourceId: string, externalId: string, payload: unknown) {
  await registerSource(db, { id: sourceId, route: ROUTES[sourceId] ?? "aggregator" });
  await storeSourceRecords(
    db,
    sourceId,
    [{ externalId, payload, payloadJson: JSON.stringify(payload), modifiedAt: null }],
    NOW,
  );
}

const storeFixture = async (sourceId: string, externalId: string) =>
  store(sourceId, externalId, await readAdvisoryFixture(`${sourceId}-${externalId}.json`));

/** Adds an Advisory row as a rebuild would, matched to Products by slug. */
async function addAdvisory(a: {
  id: string;
  publishedAt: string | null;
  severity?: "critical" | "high" | "medium" | "low" | "unscored";
  title?: string;
  matches: Record<string, "exact" | "name" | "possible">;
}) {
  const [row] = await db
    .insert(schema.advisories)
    .values({
      displayId: a.id,
      title: a.title ?? `Seeded ${a.id}`,
      severity: a.severity ?? "unscored",
      publishedAt: a.publishedAt === null ? null : new Date(a.publishedAt),
    })
    .returning({ id: schema.advisories.id });
  const advisoryId = row?.id ?? 0;
  await db.insert(schema.aliases).values({ alias: a.id, advisoryId, kind: "OTHER" });
  const products = await db.select().from(schema.products);
  for (const [slug, tier] of Object.entries(a.matches)) {
    const productId = products.find((p) => p.slug === slug)?.id ?? 0;
    await db.insert(schema.advisoryProducts).values({ advisoryId, productId, tier });
  }
}

async function get(path: string) {
  const res = await app.request(path);
  return { status: res.status, headers: res.headers, body: (await res.json()) as never };
}

const listIds = async (query: string) =>
  ((await get(`/api/advisories${query}`)).body as AdvisoryListResponse).items.map((i) => i.id);

beforeAll(async () => {
  await loadCatalog(db, await readCatalogFile(STARTER));
  await storeFixture("cve-list", "CVE-2024-4577");
  await storeFixture("nvd", "CVE-2024-4577");
  await storeFixture("cisa-kev", "CVE-2024-4577");
  await store("cisa-kev", CISA_KEV_CATALOG_LIST_ID, {
    catalogVersion: "2026.12.19",
    dateReleased: NOW.toISOString(),
    cveIds: ["CVE-2024-4577"],
  });
  await storeFixture("github-advisories", "GHSA-x7p5-p2c9-phvg");
  await storeFixture("osv", "GHSA-x7p5-p2c9-phvg");
  await rebuildAdvisories(db, { readers: fixtureAdvisoryDraftReaders, now: NOW });

  await addAdvisory({
    id: "S-1",
    publishedAt: "2026-12-10T00:00:00Z",
    severity: "high",
    title: "Stored XSS in the block editor",
    matches: { wordpress: "exact" },
  });
  await addAdvisory({
    id: "S-2",
    publishedAt: "2026-12-10T00:00:00Z",
    severity: "low",
    matches: { wordpress: "name", elementor: "possible" },
  });
  await addAdvisory({
    id: "S-3",
    publishedAt: "2026-12-05T00:00:00Z",
    severity: "medium",
    matches: { elementor: "possible" },
  });
  await addAdvisory({ id: "S-4", publishedAt: null, matches: { drupal: "exact" } });
  await addAdvisory({
    id: "S-5",
    publishedAt: "2026-11-01T00:00:00Z",
    severity: "critical",
    matches: {},
  });

  await registerSource(db, { id: PHP_FEED, route: "feed" });
  const products = await db.select().from(schema.products);
  const productId = (slug: string) => products.find((p) => p.slug === slug)?.id ?? 0;
  await db.insert(schema.bulletins).values([
    {
      productId: productId("php"),
      sourceId: PHP_FEED,
      externalId: "a",
      title: "PHP 8.4.1 released",
      url: "https://www.php.net/a",
      publishedAt: new Date("2026-12-01T00:00:00Z"),
    },
    {
      productId: productId("php"),
      sourceId: PHP_FEED,
      externalId: "b",
      title: "PHP 8.4.2 released",
      url: "https://www.php.net/b",
      // Not shown: the php.net feed's terms are not written.
      summary: "Release notes.",
      publishedAt: new Date("2026-12-15T00:00:00Z"),
    },
    {
      productId: productId("wordpress"),
      sourceId: PHP_FEED,
      externalId: "c",
      title: "Undated",
      url: "",
      publishedAt: null,
    },
  ]);
});

const PHP_FEED = feedSourceId("https://www.php.net/releases/feed.php");

async function expectInvalid(path: string, fields: string[]) {
  const { status, headers, body } = await get(path);
  expect(status).toBe(400);
  expect(headers.get("cache-control")).toBe("no-store");
  expect(body as ApiError).toEqual({
    error: { code: "invalid-request", message: "The request is not valid.", fields },
  });
  expect(JSON.stringify(body)).not.toContain("<script>");
}

async function expectNotFound(path: string) {
  const { status, headers, body } = await get(path);
  expect(status).toBe(404);
  expect(headers.get("cache-control")).toBe("no-store");
  expect(body as ApiError).toEqual({ error: { code: "not-found", message: "Not found." } });
}

describe("GET /api/advisories", () => {
  test("pages by offset, keeping the count over every page", async () => {
    const all = (await get("/api/advisories")).body as AdvisoryListResponse;
    const second = (await get("/api/advisories?limit=1&offset=1")).body as AdvisoryListResponse;
    expect(second.total).toBe(all.total);
    expect(second.items.map((a) => a.id)).toEqual([all.items[1]?.id ?? ""]);
  });

  test("counts each severity with every filter but severity, for the severity buttons", async () => {
    const all = (await get("/api/advisories")).body as AdvisoryListResponse;
    const counts = Object.values(all.bySeverity);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(all.total);
    const severity = (Object.keys(all.bySeverity) as (keyof typeof all.bySeverity)[]).find(
      (s) => all.bySeverity[s] > 0,
    );
    if (severity === undefined) throw new Error("the seed has no Advisories");
    const narrowed = (await get(`/api/advisories?severity=${severity}`))
      .body as AdvisoryListResponse;
    expect(narrowed.bySeverity).toEqual(all.bySeverity);
    expect(narrowed.total).toBe(all.bySeverity[severity]);
  });

  test("lists matched Advisories newest first, with Product chips and dates as ISO text", async () => {
    const { status, headers, body } = await get("/api/advisories");
    const list = body as AdvisoryListResponse;
    expect(status).toBe(200);
    expect(headers.get("cache-control")).toBe("public, max-age=60, stale-while-revalidate=300");
    expect(list.nextCursor).toBeNull();
    expect(list.items.map((i) => i.id)).toEqual([
      "S-2",
      "S-1",
      "CVE-2024-4577",
      "CVE-2021-21263",
      "S-4",
    ]);
    expect(list.items.slice(2, 4)).toEqual([
      {
        id: "CVE-2024-4577",
        title: expect.stringMatching(/^In PHP versions/) as unknown as string,
        severity: "critical",
        cvssScore: 9.8,
        cvssVersion: "3.1",
        publishedAt: "2024-06-09T19:52:00.000Z" as never,
        exploitedAt: "2024-06-12T00:00:00.000Z" as never,
        products: [{ slug: "php", name: "PHP", tier: "exact" }],
        bulletinCount: 0,
        fixStated: true,
        zeroDay: null,
      },
      expect.objectContaining({ id: "CVE-2021-21263", exploitedAt: null }) as never,
    ]);
    expect(list.total).toBe(5);
  });

  test("the count covers every page, not only the one returned", async () => {
    const list = (await get("/api/advisories?limit=2")).body as AdvisoryListResponse;
    expect(list.items).toHaveLength(2);
    expect(list.total).toBe(5);
  });

  test("sort=exploited lists newest added to KEV first, paged on that date", async () => {
    expect(await listIds("?sort=exploited")).toEqual(["CVE-2024-4577"]);
    expect(await listIds("?exploitedFrom=2024-06-12")).toEqual(["CVE-2024-4577"]);
    expect(await listIds("?exploitedFrom=2024-06-13")).toEqual([]);
  });

  test("sort=score lists the highest CVSS score first, unscored last, and pages on it", async () => {
    const all = (await get("/api/advisories?sort=score")).body as AdvisoryListResponse;
    const scores = all.items.map((i) => i.cvssScore ?? -1);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = `?sort=score&limit=2${cursor === null ? "" : `&cursor=${cursor}`}`;
      const page = (await get(`/api/advisories${query}`)).body as AdvisoryListResponse;
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(seen).toEqual(all.items.map((i) => i.id));
  });

  test("q takes the search field filters as well as words", async () => {
    expect(await listIds("?q=kev:true")).toEqual(["CVE-2024-4577"]);
    expect(await listIds("?q=kev:true%20php")).toEqual(["CVE-2024-4577"]);
    expect(await listIds("?q=kev:true%20wordpress")).toEqual([]);
  });

  test("zeroDay=true lists only labelled Advisories, with the label on the row", async () => {
    const label = {
      advisoryDisplayId: "CVE-2024-4577",
      proofUrl: "https://example.com/statement",
      statedBy: "CISA",
      statedOn: "2024-06-12",
    };
    await db.insert(schema.zeroDayLabels).values(label);
    try {
      const list = (await get("/api/advisories?zeroDay=true")).body as AdvisoryListResponse;
      expect(list.items.map((i) => i.id)).toEqual(["CVE-2024-4577"]);
      expect(list.items[0]?.zeroDay).toEqual({
        proofUrl: label.proofUrl,
        statedBy: "CISA",
        statedOn: "2024-06-12",
      });
    } finally {
      await db
        .delete(schema.zeroDayLabels)
        .where(eq(schema.zeroDayLabels.advisoryDisplayId, label.advisoryDisplayId));
    }
  });
});

describe("GET /api/advisories filters", () => {
  test.each([
    ["?severity=critical,low", ["S-2", "CVE-2024-4577"]],
    ["?exploited=true", ["CVE-2024-4577"]],
    ["?exploited=false", ["S-2", "S-1", "CVE-2021-21263", "S-4"]],
    ["?category=cms", ["S-2", "S-1", "S-4"]],
    ["?category=php-frameworks", ["CVE-2021-21263"]],
    ["?category=no-such-category", []],
    ["?product=php,drupal", ["CVE-2024-4577", "S-4"]],
    ["?product=elementor", []],
    ["?product=elementor&possible=true", ["S-2", "S-3"]],
    ["?category=cms&product=php", []],
    ["?vendor=php-group,drupal", ["CVE-2024-4577", "S-4"]],
    ["?vendor=laravel", ["CVE-2021-21263"]],
    ["?product=php&vendor=drupal", ["CVE-2024-4577", "S-4"]],
    ["?vendor=no-such-vendor", []],
    ["?source=nvd", ["CVE-2024-4577"]],
    ["?source=nvd,github-advisories", ["CVE-2024-4577", "CVE-2021-21263"]],
    ["?publishedFrom=2026-12-06&publishedTo=2026-12-31", ["S-2", "S-1"]],
    ["?publishedFrom=2026-12-10&publishedTo=2026-12-10", ["S-2", "S-1"]],
    ["?publishedTo=2024-06-09T19:52:00Z", ["CVE-2024-4577", "CVE-2021-21263"]],
    ["?q=block%20editors", ["S-1"]],
    ["?q=cve-2024-4577", ["CVE-2024-4577"]],
    ["?q=GHSA-x7p5-p2c9-phvg", ["CVE-2021-21263"]],
    ["?q=%27%3B%20DROP%20TABLE%20advisories", []],
    ["?q=block%20-php", ["S-1"]],
    // Only excluded words would match nearly everything, so they match nothing.
    ["?q=-zzz", []],
    ["?q=block%20or%20-zzz", []],
    // With another filter, they are taken out of its list.
    ["?category=cms&q=-block", ["S-2", "S-4"]],
    ["?q=severity:critical%20-zzz%20-%22no%20such%22", ["CVE-2024-4577"]],
    ["?q=severity:critical%20-php", []],
  ])("%s", async (query, ids) => {
    expect(await listIds(query)).toEqual(ids);
  });

  test("possible Matches widen the list and the chips only when asked for", async () => {
    expect(await listIds("?possible=true")).toEqual([
      "S-2",
      "S-1",
      "S-3",
      "CVE-2024-4577",
      "CVE-2021-21263",
      "S-4",
    ]);
    const list = (await get("/api/advisories?possible=true&limit=1")).body as AdvisoryListResponse;
    expect(list.items[0]?.products).toEqual([
      { slug: "wordpress", name: "WordPress", tier: "name" },
      { slug: "elementor", name: "Elementor", tier: "possible" },
    ]);
  });
});

describe("GET /api/advisories pages", () => {
  test("walking every page with a cursor gives each Advisory once, undated last", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const query: string = cursor === null ? "?limit=2" : `?limit=2&cursor=${cursor}`;
      const page = (await get(`/api/advisories${query}`)).body as AdvisoryListResponse;
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null);
    expect(pages).toBe(3);
    expect(seen).toEqual(["S-2", "S-1", "CVE-2024-4577", "CVE-2021-21263", "S-4"]);
  });

  test("a full last page has no next cursor", async () => {
    const page = (await get("/api/advisories?limit=5")).body as AdvisoryListResponse;
    expect(page.items).toHaveLength(5);
    expect(page.nextCursor).toBeNull();
  });
});

describe("POST of a list's query, for one too long for a URL", () => {
  const post = (path: string, body: string) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
  const slugs = (count: number) =>
    ["php", ...Array.from({ length: count - 1 }, (_, i) => `not-in-catalog-${i}`)].join(",");

  test("answers like the GET, for as many Products as a Visitor can Follow", async () => {
    const query = new URLSearchParams({ product: slugs(5_000) }).toString();
    for (const path of ["/api/advisories", "/api/bulletins", "/api/fix-first"]) {
      const { items } = (await (await post(path, query)).json()) as { items: unknown[] };
      const asGet = (await get(`${path}?product=php`)).body as { items: unknown[] };
      expect(items.length).toBeGreaterThan(0);
      expect(items).toEqual(asGet.items);
    }
    const stats = statsResponseSchema.parse(await (await post("/api/stats", query)).json());
    const asGet = statsResponseSchema.parse((await get("/api/stats?product=php")).body);
    expect(stats.newAdvisories).toEqual(asGet.newAdvisories);
    const csv = await post("/api/advisories.csv", query);
    expect(csv.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  });

  test("refuses too many Products, a bad slug and a body over the limit", async () => {
    expect((await post("/api/advisories", `product=${slugs(5_001)}`)).status).toBe(400);
    expect((await post("/api/advisories", "product=Not%20A%20Slug")).status).toBe(400);
    expect((await post("/api/advisories", `q=${"a".repeat(1024 * 1024)}`)).status).toBe(400);
  });

  test("a chunked POST counts under its sender's IP in every limit", async () => {
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: app.fetch });
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("product=php"));
        controller.close();
      },
    });
    try {
      const url = new URL("/api/fix-first", server.url);
      expect((await fetch(url, { method: "POST", body })).status).toBe(200);
    } finally {
      await server.stop(true);
    }
    const counted = await db.select({ key: schema.rateLimits.key }).from(schema.rateLimits);
    const keys = counted.map((row) => row.key).filter((key) => key.startsWith("ranked:"));
    expect(keys).toContain("ranked:127.0.0.1");
  });

  test("other routes still take only a GET", async () => {
    expect((await post("/api/catalog", "")).status).toBe(404);
  });
});

describe("GET /api/advisories.csv", () => {
  test("saves the whole filtered list as a CSV file, in the list's sort", async () => {
    const res = await app.request("/api/advisories.csv?sort=score&limit=1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="advisories.csv"');
    const lines = (await res.text()).trim().split("\r\n");
    expect(lines[0]).toStartWith("ID,");
    expect(lines.slice(1).map((line) => line.split(",")[0])).toEqual(
      ((await get("/api/advisories?sort=score")).body as AdvisoryListResponse).items.map(
        (i) => i.id,
      ),
    );
  });

  test("refuses invalid queries like the list does", async () => {
    expect((await app.request("/api/advisories.csv?sort=oldest")).status).toBe(400);
  });

  // Last in this file to call the export: it uses up the minute's exports.
  test("has its own lower limit, since one export reads many pages", async () => {
    const statuses: number[] = [];
    for (let i = 0; i <= CSV_EXPORTS_PER_MINUTE; i++) {
      statuses.push((await app.request("/api/advisories.csv")).status);
    }
    expect(statuses).toContain(429);
    expect((await app.request("/api/advisories")).status).toBe(200);
  });
});

describe("GET /api/advisories refuses invalid queries without echoing them", () => {
  test.each([
    ["?severity=<script>", ["severity"]],
    ["?exploited=maybe", ["exploited"]],
    ["?product=<script>", ["product"]],
    ["?vendor=<script>", ["vendor"]],
    ["?category=Not%20a%20slug", ["category"]],
    ["?source=%3Cscript%3E", ["source"]],
    ["?publishedFrom=last-week", ["publishedFrom"]],
    ["?cursor=<script>", ["cursor"]],
    ["?limit=500", ["limit"]],
    ["?limit=abc&severity=bad", ["severity", "limit"]],
    [`?q=${"a".repeat(201)}`, ["q"]],
  ])("%s", async (query, fields) => {
    await expectInvalid(`/api/advisories${query}`, fields);
  });

  test("unknown query fields are ignored", async () => {
    expect((await get("/api/advisories?utm_source=x")).status).toBe(200);
  });
});

describe("GET /api/advisories/:id", () => {
  test("shows everything the Advisory page needs, by any Alias", async () => {
    const { status, body } = await get("/api/advisories/cve-2024-4577");
    const page = body as AdvisoryPageResponse;
    expect(status).toBe(200);
    expect(page).toMatchObject({
      id: "CVE-2024-4577",
      severity: "critical",
      cvssScore: 9.8,
      cvssVersion: "3.1",
      exploitedAt: "2024-06-12T00:00:00.000Z",
      firstSeenAt: NOW.toISOString(),
      aliases: [{ id: "CVE-2024-4577", kind: "CVE" }],
      products: [
        {
          slug: "php",
          name: "PHP",
          tier: "exact",
          identifier: { kind: "cpe", label: expect.stringContaining("cpe:2.3:a:php:php") },
        },
      ],
    });
    expect(page.scores).toContainEqual(
      expect.objectContaining({ sourceId: "nvd", version: "3.1", score: 9.8 }) as never,
    );
    expect(page.references.length).toBeGreaterThan(0);
    expect(page.affected.length).toBeGreaterThan(0);
    expect(page.affected[0]).toEqual({
      sourceId: expect.any(String),
      kind: expect.any(String),
      label: expect.any(String),
      versions: expect.anything(),
    } as never);
    expect(page.sources.map((s) => [s.sourceId, s.recordUrl])).toEqual([
      ["cisa-kev", null],
      ["cve-list", "https://www.cve.org/CVERecord?id=CVE-2024-4577"],
      ["nvd", "https://nvd.nist.gov/vuln/detail/CVE-2024-4577"],
    ]);
    expect(page.sources[2]?.attribution).toEqual({
      name: "NVD",
      homepage: "https://nvd.nist.gov/",
      termsUrl: "https://nvd.nist.gov/developers/terms-of-use",
      notice: "This product uses the NVD API but is not endorsed or certified by the NVD.",
      licence: null,
      licenceUrl: null,
    });
    expect(page.sources[0]?.fetchedAt).toBe(NOW.toISOString() as never);
  });

  test("a GHSA Alias finds the CVE it was merged into, with GitHub's licence", async () => {
    const page = (await get("/api/advisories/GHSA-x7p5-p2c9-phvg")).body as AdvisoryPageResponse;
    expect(page.id).toBe("CVE-2021-21263");
    const github = page.sources.find((s) => s.sourceId === "github-advisories");
    expect(github?.recordUrl).toBe("https://github.com/advisories/GHSA-x7p5-p2c9-phvg");
    expect(github?.attribution?.licence).toBe("CC BY 4.0");
  });

  test("an Advisory with no records has empty scores and sources", async () => {
    const page = (await get("/api/advisories/S-1")).body as AdvisoryPageResponse;
    expect(page).toMatchObject({
      id: "S-1",
      scores: [],
      references: [],
      sources: [],
      affected: [],
      publishedAt: "2026-12-10T00:00:00.000Z",
    });
  });

  test("unknown IDs are 404 and malformed ones 400", async () => {
    await expectNotFound("/api/advisories/CVE-1999-0001");
    await expectInvalid("/api/advisories/%3Cscript%3E", ["id"]);
  });
});

describe("GET /api/advisories/:id/source-records", () => {
  test("returns each raw record it was built from", async () => {
    const { status, body } = await get("/api/advisories/CVE-2024-4577/source-records");
    const records = body as { items: { sourceId: string; externalId: string; payload: unknown }[] };
    expect(status).toBe(200);
    expect(records.items.map((r) => r.sourceId)).toEqual(["cisa-kev", "cve-list", "nvd"]);
    expect(records.items[2]?.payload).toEqual(await readAdvisoryFixture("nvd-CVE-2024-4577.json"));
  });

  test("unknown IDs are 404 and malformed ones 400", async () => {
    await expectNotFound("/api/advisories/CVE-1999-0001/source-records");
    await expectInvalid("/api/advisories/a%20b/source-records", ["id"]);
  });
});

describe("GET /api/bulletins", () => {
  test("counts every Bulletin and pages by offset", async () => {
    const all = (await get("/api/bulletins")).body as BulletinListResponse;
    const second = (await get("/api/bulletins?limit=1&offset=1")).body as BulletinListResponse;
    expect(second.total).toBe(all.items.length);
    expect(second.items.map((b) => b.title)).toEqual([all.items[1]?.title ?? ""]);
    await expectInvalid("/api/bulletins?offset=-1", ["offset"]);
  });

  test("lists Bulletins newest first with their Product and feed name", async () => {
    const list = (await get("/api/bulletins")).body as BulletinListResponse;
    expect(list.nextCursor).toBeNull();
    expect(list.items.map((b) => b.title)).toEqual([
      "PHP 8.4.2 released",
      "PHP 8.4.1 released",
      "Undated",
    ]);
    expect(list.items[0]).toEqual({
      title: "PHP 8.4.2 released",
      url: "https://www.php.net/b",
      summary: "",
      publishedAt: "2026-12-15T00:00:00.000Z" as never,
      product: { slug: "php", name: "PHP" },
      source: { id: PHP_FEED, name: "www.php.net feed", publisherKind: null },
    });
  });

  test("filters by Product or Category and pages with a cursor", async () => {
    const titles = async (q: string) =>
      ((await get(`/api/bulletins${q}`)).body as BulletinListResponse).items.map((b) => b.title);
    expect(await titles("?product=wordpress")).toEqual(["Undated"]);
    expect(await titles("?vendor=php-group")).toEqual(["PHP 8.4.2 released", "PHP 8.4.1 released"]);
    expect(await titles("?product=wordpress&vendor=php-group")).toHaveLength(3);
    expect(await titles("?category=languages-runtimes")).toEqual([
      "PHP 8.4.2 released",
      "PHP 8.4.1 released",
    ]);
    const first = (await get("/api/bulletins?limit=2")).body as BulletinListResponse;
    expect(first.nextCursor).not.toBeNull();
    expect(await titles(`?limit=2&cursor=${first.nextCursor}`)).toEqual(["Undated"]);
  });

  test("refuses invalid queries", async () => {
    await expectInvalid("/api/bulletins?limit=0", ["limit"]);
  });
});

describe("Catalog routes", () => {
  test("GET /api/categories counts each Category's Products", async () => {
    const { status, body } = await get("/api/categories");
    expect(status).toBe(200);
    expect(body).toEqual({
      items: [
        { slug: "cms", name: "CMS", productCount: 2 },
        { slug: "languages-runtimes", name: "Languages & runtimes", productCount: 1 },
        { slug: "php-frameworks", name: "PHP frameworks", productCount: 1 },
        { slug: "wordpress-plugins", name: "WordPress plugins", productCount: 1 },
      ].map((c) => ({
        ...c,
        totalProductCount: c.productCount,
        advisoryCount: null,
        linkCount: 0,
        feedItemCount: 0,
        description: null,
        kind: "products",
        parents: [],
        icon: null,
        featured: false,
        section: false,
      })),
    } as never);
  });

  test("Categories form a tree with kinds; inactive ones are left out", async () => {
    const tree = parseCatalogYaml(`
categories:
  - { name: Standards, kind: directory, icon: scale, featured: true, active: false }
  - name: NIST CSF
    kind: directory
    parents: [{ name: Standards, position: 2 }, { name: CMS, position: 1 }]
    related: [Languages & runtimes, Seeded later]
    description: The NIST Cybersecurity Framework.
    links: [{ label: NIST, url: "https://www.nist.gov/cyberframework" }]
  - { name: Seeded later, kind: feed, parents: [{ name: CMS }] }
  - name: CMS
  - name: Languages & runtimes
`);
    await loadCatalog(db, tree);
    try {
      const list = (await get("/api/categories")).body as CategoryListResponse;
      expect(list.items.map((c) => c.slug)).not.toContain("standards");
      expect(list.items.find((c) => c.slug === "nist-csf")).toEqual({
        slug: "nist-csf",
        name: "NIST CSF",
        productCount: 0,
        totalProductCount: 0,
        advisoryCount: null,
        linkCount: 1,
        feedItemCount: 0,
        description: "The NIST Cybersecurity Framework.",
        kind: "directory",
        // Standards is inactive, so only CMS is listed.
        parents: [{ slug: "cms", position: 1 }],
        icon: null,
        featured: false,
        section: false,
      });
      expect((await get("/api/categories/nist-csf")).body).toEqual({
        slug: "nist-csf",
        name: "NIST CSF",
        kind: "directory",
        description: "The NIST Cybersecurity Framework.",
        icon: null,
        seoTitle: null,
        seoDescription: null,
        featured: false,
        parents: [{ slug: "cms", name: "CMS" }],
        children: [],
        related: [{ slug: "languages-runtimes", name: "Languages & runtimes" }],
        links: [{ label: "NIST", url: "https://www.nist.gov/cyberframework" }],
        products: [],
        feeds: [],
        filterRule: null,
        advisoryCount: null,
      } as never);
      const cms = (await get("/api/categories/cms")).body as CategoryPageResponse;
      expect(cms.children).toEqual([{ slug: "nist-csf", name: "NIST CSF", kind: "directory" }]);
      await expectNotFound("/api/categories/standards");
    } finally {
      await db
        .delete(schema.categories)
        .where(inArray(schema.categories.slug, ["standards", "nist-csf", "seeded-later"]));
    }
  });

  test("GET /api/categories counts down the tree, and a top-level filter's Advisories", async () => {
    const tree = parseCatalogYaml(`
categories:
  - { name: Software, section: true }
  - { name: Groups, parents: [{ name: Software }] }
  - { name: CMS, parents: [{ name: Groups }] }
  - { name: Languages & runtimes, parents: [{ name: Groups }] }
  - { name: PHP frameworks, parents: [{ name: Software }] }
  - { name: WordPress plugins, parents: [{ name: Software }] }
  - { name: Exploited, kind: advisory-filter, section: true, filter: { exploited: true } }
`);
    await loadCatalog(db, tree);
    try {
      const list = (await get("/api/categories")).body as CategoryListResponse;
      const bySlug = new Map(list.items.map((c) => [c.slug, c]));
      expect(bySlug.get("software")).toMatchObject({ productCount: 0, totalProductCount: 5 });
      expect(bySlug.get("groups")).toMatchObject({ totalProductCount: 3 });
      // A group lists what its sub-Categories hold, also two levels down.
      const cms = await listIds("?category=cms");
      expect(cms.length).toBeGreaterThan(0);
      for (const id of cms) expect(await listIds("?category=groups")).toContain(id);
      expect(await listIds("?category=software")).toEqual(
        expect.arrayContaining([...cms, ...(await listIds("?category=php-frameworks"))]),
      );
      const exploited = (await get("/api/categories/exploited")).body as CategoryPageResponse;
      expect(exploited.advisoryCount).toBeGreaterThan(0);
      expect(bySlug.get("exploited")?.advisoryCount).toBe(exploited.advisoryCount as number);
    } finally {
      await db
        .delete(schema.categories)
        .where(inArray(schema.categories.slug, ["software", "groups", "exploited"]));
    }
  });

  test("GET /api/categories/:slug lists its Products", async () => {
    expect((await get("/api/categories/cms")).body).toEqual({
      slug: "cms",
      name: "CMS",
      kind: "products",
      description: null,
      icon: null,
      seoTitle: null,
      seoDescription: null,
      featured: false,
      parents: [],
      children: [],
      related: [],
      links: [],
      products: [
        { slug: "drupal", name: "Drupal" },
        { slug: "wordpress", name: "WordPress" },
      ],
      feeds: [],
      filterRule: null,
      advisoryCount: null,
    } as never);
    await expectNotFound("/api/categories/nothing-here");
    await expectInvalid("/api/categories/Not_A_Slug", ["slug"]);
  });

  test("GET /api/products/:slug shows its Categories, Identifiers, feeds and Coverage", async () => {
    await registerSource(db, { id: "github-advisories", route: "keyed" });
    await acquireSyncLease(db, "github-advisories", "t", NOW, 60_000);
    await recordSyncFailure(db, {
      sourceId: "github-advisories",
      token: "t",
      error: "HTTP 503",
      now: NOW,
    });
    const never = { status: null, lastAttemptAt: null, lastSuccessAt: null, lastError: null };
    expect((await get("/api/products/php")).body).toEqual({
      slug: "php",
      name: "PHP",
      vendor: { slug: "php-group", name: "The PHP Group" },
      description: null,
      website: null,
      categories: [{ slug: "languages-runtimes", name: "Languages & runtimes" }],
      identifiers: [
        { kind: "github-repo", label: "github-repo php/php-src" },
        { kind: "cve-name", label: "cve-name PHP Group / PHP" },
        { kind: "cpe", label: "cpe cpe:2.3:a:php:php" },
        { kind: "endoflife-date", label: "endoflife-date php" },
      ],
      lifecycle: [],
      releases: [],
      lifecycleSource: null,
      feeds: ["https://www.php.net/releases/feed.php"],
      // CVE-2024-4577, Exploited and critical; possible Matches are not counted.
      stats: {
        advisories: 1,
        exploited: 1,
        bySeverity: { critical: 1, high: 0, medium: 0, low: 0, unscored: 0 },
        byYear: [{ year: 2024, advisories: 1, exploited: 1 }],
      },
      // From our Source definitions: OSV, Wordfence and CISA KEV match none of PHP's Identifiers.
      coverage: [
        { sourceId: "nvd", name: "NVD", matchesOn: ["cpe cpe:2.3:a:php:php"], ...never },
        {
          sourceId: "github-advisories",
          name: "GitHub Advisory Database",
          matchesOn: ["github-repo php/php-src"],
          status: "failing",
          lastAttemptAt: NOW.toISOString(),
          lastSuccessAt: null,
          lastError: "HTTP 503",
        },
        {
          sourceId: "cve-list",
          name: "CVE List (CVE Program)",
          matchesOn: ["cve-name PHP Group / PHP", "cpe cpe:2.3:a:php:php"],
          ...never,
        },
        {
          sourceId: "endoflife-date",
          name: "endoflife.date",
          matchesOn: ["endoflife-date php"],
          ...never,
        },
        {
          sourceId: PHP_FEED,
          name: "www.php.net feed",
          matchesOn: ["https://www.php.net/releases/feed.php"],
          ...never,
        },
      ],
    } as never);
    await expectNotFound("/api/products/nothing-here");
    await expectInvalid("/api/products/%3Cscript%3E", ["slug"]);
  });
});

test("GET /api/products/:slug/fixes gives each Source's stated fixes, by Source name", async () => {
  const { status, body } = await get("/api/products/php/fixes");
  expect(status).toBe(200);
  const { items, nextCursor } = body as ProductFixesResponse;
  expect(nextCursor).toBeNull();
  expect(items.map((i) => i.id)).toEqual(["CVE-2024-4577"]);
  expect(items[0]?.versions[0]).toEqual({
    sourceId: "cve-list",
    source: "CVE List (CVE Program)",
    affected: [">= 8.1.*, < 8.1.29", ">= 8.2.*, < 8.2.20", ">= 8.3.*, < 8.3.8"],
    fixed: ["8.1.29", "8.2.20", "8.3.8"],
  });
  await expectNotFound("/api/products/nothing-here/fixes");
  await expectInvalid("/api/products/php/fixes?limit=0", ["limit"]);
});

const NO_SEVERITIES = { critical: 0, high: 0, medium: 0, low: 0, unscored: 0 };

describe("GET /api/products", () => {
  test("returns the named Products by name, leaving out slugs not in the Catalog", async () => {
    const { status, headers, body } = await get("/api/products?slug=wordpress,php,gone-now");
    expect(status).toBe(200);
    expect(headers.get("Cache-Control")).toContain("max-age=60");
    expect(body).toEqual({
      items: [
        {
          slug: "php",
          name: "PHP",
          vendor: "The PHP Group",
          category: { slug: "languages-runtimes", name: "Languages & runtimes" },
          advisories: { bySeverity: { ...NO_SEVERITIES, critical: 1 }, exploited: 1 },
        },
        {
          slug: "wordpress",
          name: "WordPress",
          vendor: "WordPress",
          category: { slug: "cms", name: "CMS" },
          advisories: { bySeverity: { ...NO_SEVERITIES, high: 1, low: 1 }, exploited: 0 },
        },
      ],
    } as never);
  });

  test("lists every Product by name when no slug is given (the A to Z page)", async () => {
    const { status, body } = await get("/api/products");
    expect(status).toBe(200);
    const items = (body as { items: { slug: string; name: string }[] }).items;
    expect(items.length).toBeGreaterThan(2);
    const names = items.map((p) => p.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  test("needs up to 200 valid slugs", async () => {
    await expectInvalid("/api/products?slug=Not%20A%20Slug", ["slug"]);
    const tooMany = Array.from({ length: 201 }, (_, i) => `p${i}`).join(",");
    await expectInvalid(`/api/products?slug=${tooMany}`, ["slug"]);
  });
});

describe("Vendor routes", () => {
  test("each full list says how many the other one holds", async () => {
    type FullList = { items: unknown[]; vendorCount?: number; productCount?: number };
    const products = (await get("/api/products")).body as FullList;
    const vendors = (await get("/api/vendors")).body as FullList;
    expect(products.vendorCount).toBe(vendors.items.length);
    expect(vendors.productCount).toBe(products.items.length);
  });

  test("GET /api/vendors lists every Vendor with its Products' slugs, or some by slug", async () => {
    const all = (await get("/api/vendors")).body as { items: { slug: string }[] };
    expect(all.items.map((v) => v.slug)).toEqual([
      "drupal",
      "elementor",
      "laravel",
      "php-group",
      "wordpress",
    ]);
    expect((await get("/api/vendors?slug=php-group,gone-now")).body).toEqual({
      items: [
        {
          slug: "php-group",
          name: "The PHP Group",
          productSlugs: ["php"],
          advisories: { bySeverity: { ...NO_SEVERITIES, critical: 1 }, exploited: 1 },
        },
      ],
    } as never);
    await expectInvalid("/api/vendors?slug=Not%20A%20Slug", ["slug"]);
  });

  test("GET /api/vendors/:slug shows its text, links and Products", async () => {
    expect((await get("/api/vendors/drupal")).body).toEqual({
      slug: "drupal",
      name: "Drupal",
      description: "The open-source project behind Drupal.",
      website: "https://www.drupal.org",
      securityUrl: "https://www.drupal.org/security",
      products: [{ slug: "drupal", name: "Drupal" }],
      coverage: expect.anything(),
    } as never);
    await expectNotFound("/api/vendors/nothing-here");
    await expectInvalid("/api/vendors/%3Cscript%3E", ["slug"]);
  });
});

describe("a Vendor's Coverage", () => {
  test("lists each covering Source once, and the Products no working Source covers", async () => {
    const vendor = (await get("/api/vendors/php-group")).body as VendorPageResponse;
    const product = (await get("/api/products/php")).body as ProductPageResponse;
    const covering = product.coverage.filter((s) => s.sourceId !== "endoflife-date");
    expect(vendor.coverage.sources).toEqual(
      covering.map(({ sourceId, name, status, matchesOn }) => ({
        sourceId,
        name,
        status,
        feedUrl: matchesOn.find((m) => m.startsWith("https://")) ?? null,
        productCount: 1,
      })),
    );
    expect(vendor.coverage.uncoveredProducts).toEqual(
      covering.some((s) => s.status === "working") ? [] : ["php"],
    );
  });
});

describe("a Vendor with several Products", () => {
  test("counts each Source once per Product and names only the uncovered ones", async () => {
    const { products, vendors } = schema;
    const [php] = await db.select().from(vendors).where(eq(vendors.slug, "php-group"));
    const [drupal] = await db.select().from(products).where(eq(products.slug, "drupal"));
    const move = (vendorId: number | null) =>
      db.update(products).set({ vendorId }).where(eq(products.slug, "drupal"));
    await move(php?.id ?? null);
    try {
      const coveringOf = async (slug: string) =>
        ((await get(`/api/products/${slug}`)).body as ProductPageResponse).coverage.filter(
          (s) => s.sourceId !== "endoflife-date",
        );
      const each = { drupal: await coveringOf("drupal"), php: await coveringOf("php") };
      const vendor = (await get("/api/vendors/php-group")).body as VendorPageResponse;
      const ids = [...each.drupal, ...each.php].map((s) => s.sourceId);
      expect(
        Object.fromEntries(vendor.coverage.sources.map((s) => [s.sourceId, s.productCount])),
      ).toEqual(
        Object.fromEntries(ids.map((id) => [id, ids.filter((other) => other === id).length])),
      );
      expect(Math.max(...vendor.coverage.sources.map((s) => s.productCount))).toBe(2);
      expect(vendor.coverage.uncoveredProducts).toEqual(
        Object.entries(each)
          .filter(([, covering]) => !covering.some((s) => s.status === "working"))
          .map(([slug]) => slug),
      );
    } finally {
      await move(drupal?.vendorId ?? null);
    }
  });
});

describe("GET /api/search", () => {
  const empty = {
    idMatch: null,
    filter: null,
    advisories: [],
    products: [],
    vendors: [],
    categories: [],
    bulletins: [],
    threatProfiles: [],
    counts: expect.any(Object) as never,
  };
  let categoryId = 0;
  let s1 = 0;
  beforeAll(async () => {
    const [category] = await db
      .insert(schema.categories)
      .values({
        slug: "xss",
        name: "Cross-site scripting",
        kind: "advisory-filter",
        active: true,
        filter: { cwe: [79] },
      })
      .returning({ id: schema.categories.id });
    categoryId = category?.id ?? 0;
    const [advisory] = await db
      .select({ id: schema.advisories.id })
      .from(schema.advisories)
      .where(eq(schema.advisories.displayId, "S-1"));
    s1 = advisory?.id ?? 0;
    await db
      .insert(schema.advisoryWeaknesses)
      .values({ advisoryId: s1, cweId: "CWE-79", sources: ["nvd"] });
    await registerSource(db, { id: "misp-galaxy", route: "dataset" });
    const [profile] = await db
      .insert(schema.threatProfiles)
      .values({
        kind: "actor",
        sourceId: "misp-galaxy",
        externalId: "T9",
        name: "Sofacy",
        description: "",
      })
      .returning({ id: schema.threatProfiles.id });
    await db
      .insert(schema.threatProfileAliases)
      .values({ profileId: profile?.id ?? 0, alias: "Wordy Bear" });
  });
  afterAll(async () => {
    await db.delete(schema.categories).where(eq(schema.categories.id, categoryId));
    await db.delete(schema.advisoryWeaknesses).where(eq(schema.advisoryWeaknesses.advisoryId, s1));
    // Deletes its profile too, and leaves the Source list as later tests expect.
    await db.delete(schema.sources).where(eq(schema.sources.id, "misp-galaxy"));
  });

  test("finds Products, Vendors, Categories and threat profiles by name, prefix first", async () => {
    expect((await get("/api/search?q=word")).body).toEqual({
      ...empty,
      products: [{ slug: "wordpress", name: "WordPress" }],
      vendors: [{ slug: "wordpress", name: "WordPress" }],
      categories: [{ slug: "wordpress-plugins", name: "WordPress plugins" }],
      threatProfiles: [
        { kind: "actor", sourceId: "misp-galaxy", externalId: "T9", name: "Sofacy" },
      ],
    } as never);
    expect(
      ((await get("/api/search?q=t9")).body as SearchResponse).threatProfiles.map((p) => p.name),
    ).toEqual(["Sofacy"]);
  });

  test("counts every match in each group, not only the five shown", async () => {
    expect(((await get("/api/search?q=word")).body as SearchResponse).counts).toEqual({
      advisories: 0,
      products: 1,
      vendors: 1,
      categories: 1,
      bulletins: 0,
      threatProfiles: 1,
    });
    const php = (await get("/api/search?q=php")).body as SearchResponse;
    expect(php.counts.bulletins).toBe(php.bulletins.length);
    expect(php.counts.advisories).toBe(
      ((await get("/api/advisories?q=php")).body as AdvisoryListResponse).total,
    );
  });

  test("an ID opens its record: an Advisory by any Alias", async () => {
    expect((await get("/api/search?q=ghsa-x7p5-p2c9-phvg")).body).toEqual({
      ...empty,
      idMatch: { kind: "advisory", id: "CVE-2021-21263" },
      advisories: [
        { id: "CVE-2021-21263", title: "Unexpected bindings in QueryBuilder", severity: "medium" },
      ],
    } as never);
  });

  test("a CWE ID opens its weakness Category and filters Advisories", async () => {
    expect((await get("/api/search?q=CWE-79")).body).toEqual({
      ...empty,
      idMatch: { kind: "category", slug: "xss" },
      filter: "CWE-79",
      advisories: [{ id: "S-1", title: "Stored XSS in the block editor", severity: "high" }],
      categories: [{ slug: "xss", name: "Cross-site scripting" }],
    } as never);
  });

  test("words rank Advisories across all of them; field filters narrow them", async () => {
    const ids = async (q: string) =>
      ((await get(`/api/search?q=${encodeURIComponent(q)}`)).body as SearchResponse).advisories.map(
        (a) => a.id,
      );
    expect(await ids("block editor")).toEqual(["S-1"]);
    expect(await ids("-zzz")).toEqual([]);
    expect(await ids("severity:high")).toContain("S-1");
    expect(await ids("severity:low cwe:79")).toEqual([]);
    expect(await ids("kev:true")).toEqual(["CVE-2024-4577"]);
    // An ID with field filters still finds its Advisory when it passes them, but opens nothing.
    const named = (await get("/api/search?q=CVE-2024-4577%20kev:true")).body as SearchResponse;
    expect(named.advisories.map((a) => a.id)).toEqual(["CVE-2024-4577"]);
    expect(named.idMatch).toBeNull();
    expect(await ids("CVE-2024-4577 severity:low")).toEqual([]);
    const unknown = (await get("/api/search?q=colour:blue")).body as SearchResponse;
    expect(unknown.filter).toBeNull();
  });

  test("finds Bulletins by words in their title, newest first", async () => {
    const found = (await get("/api/search?q=released")).body as SearchResponse;
    expect(found.bulletins.map((b) => b.url)).toEqual([
      "https://www.php.net/b",
      "https://www.php.net/a",
    ]);
  });

  test("matches % and _ literally", async () => {
    expect((await get("/api/search?q=%25")).body).toEqual(empty as never);
    expect((await get("/api/search?q=_")).body).toEqual(empty as never);
  });

  test("needs a short q", async () => {
    await expectInvalid("/api/search", ["q"]);
    await expectInvalid("/api/search?q=%20", ["q"]);
    await expectInvalid(`/api/search?q=${"a".repeat(201)}`, ["q"]);
  });
});

describe("GET /api/stats", () => {
  test("returns 12 weekly counts per tile, ending now", async () => {
    const before = Date.now();
    const { status, headers, body } = await get("/api/stats?product=php,wordpress");
    expect(status).toBe(200);
    expect(headers.get("Cache-Control")).toContain("max-age=60");
    const stats = statsResponseSchema.parse(body);
    expect(stats.to.getTime()).toBeGreaterThanOrEqual(before);
    for (const tile of [stats.newAdvisories, stats.critical, stats.exploited, stats.bulletins]) {
      expect(tile).toHaveLength(12);
    }
  });

  test("refuses invalid queries", async () => {
    expect((await get("/api/stats?product=Not%20A%20Slug")).status).toBe(400);
    expect((await get("/api/stats?vendor=Not%20A%20Slug")).status).toBe(400);
  });

  test("counts a Vendor's Products like those Products", async () => {
    const byVendor = statsResponseSchema.parse((await get("/api/stats?vendor=php-group")).body);
    const byProduct = statsResponseSchema.parse((await get("/api/stats?product=php")).body);
    expect(byVendor.newAdvisories).toEqual(byProduct.newAdvisories);
    expect(byVendor.bulletins).toEqual(byProduct.bulletins);
  });
});

describe("GET /api/fix-first", () => {
  test("ranks a scope's Advisories with the method and reasons", async () => {
    const { status, body } = await get("/api/fix-first?product=php,wordpress");
    expect(status).toBe(200);
    const list = fixFirstResponseSchema.parse(body);
    expect(list.method).toBe("fix-first-1");
    expect(list.items[0]).toMatchObject({ id: "CVE-2024-4577", tier: 1, tierLabel: "Exploited" });
    expect(list.items[0]?.reasons[0]).toStartWith("Exploited (KEV, ");
  });

  test("cuts each page from one ranking, and an unaligned page reads its own", async () => {
    const all = fixFirstResponseSchema.parse(
      (await get("/api/fix-first?catalog=true&limit=100")).body,
    );
    for (const [limit, offset] of [
      [1, 1],
      [2, 99],
    ] as const) {
      const page = fixFirstResponseSchema.parse(
        (await get(`/api/fix-first?catalog=true&limit=${limit}&offset=${offset}`)).body,
      );
      expect(page.items.map((i) => i.id)).toEqual(
        all.items.slice(offset, offset + limit).map((i) => i.id),
      );
      expect(page.total).toBe(all.total);
    }
  });

  test("ranks the whole Catalog only when asked to", async () => {
    const { status, body } = await get("/api/fix-first?catalog=true");
    expect(status).toBe(200);
    const list = fixFirstResponseSchema.parse(body);
    expect(list.items[0]).toMatchObject({ id: "CVE-2024-4577", tier: 1 });
  });

  test("refuses a request without a scope, or with a bad one", async () => {
    expect((await get("/api/fix-first")).status).toBe(400);
    expect((await get("/api/fix-first?catalog=false")).status).toBe(400);
    expect((await get("/api/fix-first?product=Not%20A%20Slug")).status).toBe(400);
    expect((await get("/api/fix-first?category=cms&limit=101")).status).toBe(400);
  });

  test("narrows the ranking by severity, exploited and published date", async () => {
    const all = fixFirstResponseSchema.parse(
      (await get("/api/fix-first?catalog=true&limit=100")).body,
    );
    const exploited = fixFirstResponseSchema.parse(
      (await get("/api/fix-first?catalog=true&limit=100&exploited=true")).body,
    );
    expect(exploited.total).toBeGreaterThan(0);
    expect(exploited.items.every((i) => i.exploitedAt !== null)).toBe(true);
    // Narrowing keeps the ranking's order.
    expect(exploited.items.map((i) => i.id)).toEqual(
      all.items.filter((i) => i.exploitedAt !== null).map((i) => i.id),
    );
    const critical = fixFirstResponseSchema.parse(
      (await get("/api/fix-first?catalog=true&severity=critical")).body,
    );
    expect(critical.items.every((i) => i.severity === "critical")).toBe(true);
    const future = fixFirstResponseSchema.parse(
      (await get("/api/fix-first?catalog=true&publishedFrom=2999-01-01")).body,
    );
    expect(future.total).toBe(0);
  });

  test("refuses a bad filter", async () => {
    expect((await get("/api/fix-first?catalog=true&severity=urgent")).status).toBe(400);
    expect((await get("/api/fix-first?catalog=true&exploited=maybe")).status).toBe(400);
    expect((await get("/api/fix-first?catalog=true&publishedFrom=yesterday")).status).toBe(400);
  });
});

describe("GET /api/sources", () => {
  test("lists each Source's attribution and health", async () => {
    await registerSource(db, { id: "retired-source", route: "aggregator" });
    await recordSyncNeedsKey(db, "nvd", NOW);
    await acquireSyncLease(db, PHP_FEED, "t", NOW, 60_000);
    await recordSyncFailure(db, { sourceId: PHP_FEED, token: "t", error: "HTTP 404", now: NOW });
    const { status, body } = await get("/api/sources");
    const items = (body as { items: { id: string }[] }).items;
    expect(status).toBe(200);
    expect(items.map((s) => s.id)).toEqual([
      "cisa-kev",
      "cve-list",
      PHP_FEED,
      "github-advisories",
      "nvd",
      "osv",
      "retired-source",
    ]);
    // A feed posts Bulletins, never Advisories.
    expect(items.find((s) => s.id === PHP_FEED)).toMatchObject({
      reportsAdvisories: false,
      behind: true,
    });
    expect(items.find((s) => s.id === "nvd")).toEqual({
      id: "nvd",
      route: "keyed",
      reportsAdvisories: true,
      attribution: {
        name: "NVD",
        homepage: "https://nvd.nist.gov/",
        termsUrl: "https://nvd.nist.gov/developers/terms-of-use",
        notice: "This product uses the NVD API but is not endorsed or certified by the NVD.",
        licence: null,
        licenceUrl: null,
      },
      terms: expect.objectContaining({ review: "needs-review", display: "full" }),
      status: "needs-key",
      lastAttemptAt: NOW.toISOString(),
      lastSuccessAt: null,
      failingSince: null,
      lastError: "Skipped: this Source needs an API key, and none is set",
      syncIntervalMinutes: 60,
      behind: false,
      syncing: false,
    } as never);
    // Earlier tests left one Source failing; NVD without a key and the dead feed do not count.
    expect(body).toMatchObject({ freshness: "partial", sourcesBehind: 1 });
    // The same rule as /health/sync: the failing Source has failed since NOW, over a day ago.
    expect(body).toMatchObject({ healthy: false });
    expect(items.find((s) => s.id === PHP_FEED)).toMatchObject({
      attribution: { name: "www.php.net feed" },
      terms: { review: "needs-review", display: "link-only", commercial: "unknown" },
    });
    expect((items.find((s) => s.id === "nvd") as { terms?: object })?.terms).not.toHaveProperty(
      "logos",
    );
    expect(items.find((s) => s.id === "retired-source")).toMatchObject({
      attribution: null,
      status: null,
      syncIntervalMinutes: null,
    });
  });

  test("reports no interval when the schedule is off", async () => {
    const off = createApp(db, { syncIntervalMinutes: 0 });
    const body = (await (await off.request("/api/sources")).json()) as {
      items: { syncIntervalMinutes: number | null }[];
    };
    expect(body.items.every((s) => s.syncIntervalMinutes === null)).toBe(true);
  });
});

test("the Sources, Categories and each stats query are read once a minute, not per request", async () => {
  const paths = ["/api/sources", "/api/categories", "/api/stats", "/api/stats?product=php"];
  const before = await Promise.all(paths.map(get));
  await registerSource(db, { id: "added-later", route: "aggregator" });
  await db.insert(schema.categories).values({ slug: "added-later", name: "Added later" });
  await addAdvisory({
    id: "S-LATER",
    publishedAt: new Date(Date.now() - 3_600_000).toISOString(),
    severity: "critical",
    matches: { php: "exact" },
  });
  try {
    for (const [i, path] of paths.entries()) {
      const again = await get(path);
      expect(again.headers.get("Content-Type")).toStartWith("application/json");
      expect(again.body).toEqual(before[i]?.body as never);
      // Another server, with nothing kept yet, reads the change.
      const fresh = await (await createApp(db).request(path)).json();
      expect(JSON.stringify(fresh)).not.toBe(JSON.stringify(again.body));
    }
    const [all, php] = [before[2], before[3]].map((r) => statsResponseSchema.parse(r?.body));
    expect(all?.newAdvisories).not.toEqual(php?.newAdvisories);
  } finally {
    await db.delete(schema.sources).where(eq(schema.sources.id, "added-later"));
    await db.delete(schema.categories).where(eq(schema.categories.slug, "added-later"));
    await db.delete(schema.advisories).where(eq(schema.advisories.displayId, "S-LATER"));
  }
});

test("unknown /api paths answer with the JSON error", async () => {
  await expectNotFound("/api/nothing");
  await expectNotFound("/api");
});

test("only http(s) references reach the page, typed and merged across Sources", async () => {
  const nvd = (await readAdvisoryFixture("nvd-CVE-2024-4577.json")) as {
    cve: { references: { url: string; tags?: string[] }[] };
  };
  // The CVE List record lists the GHSA link untagged; NVD tags it.
  for (const r of nvd.cve.references) r.tags = ["Vendor Advisory"];
  nvd.cve.references.push(
    { url: "javascript:alert(1)", tags: ["Exploit"] },
    { url: "data:text/html,x" },
    { url: "https://example.com/poc", tags: ["Exploit", "Third Party Advisory"] },
  );
  await db
    .update(schema.sourceRecords)
    .set({ payload: nvd })
    .where(eq(schema.sourceRecords.sourceId, "nvd"));
  const page = (await get("/api/advisories/CVE-2024-4577")).body as AdvisoryPageResponse;
  expect(page.references).toEqual([
    {
      url: "https://github.com/php/php-src/security/advisories/GHSA-3qgc-jrrr-25jv",
      type: "advisory",
    },
    { url: "https://example.com/poc", type: "exploit" },
  ]);
});

test("a record its reader cannot read is left out of scores and references", async () => {
  await db
    .update(schema.sourceRecords)
    .set({ payload: { not: "an NVD record" } })
    .where(eq(schema.sourceRecords.sourceId, "nvd"));
  const page = (await get("/api/advisories/CVE-2024-4577")).body as AdvisoryPageResponse;
  expect(page.scores.some((s) => s.sourceId === "nvd")).toBe(false);
  expect(page.sources.map((s) => s.sourceId)).toContain("nvd");
});

test("the Advisory page lists vendor remediations and each CWE's CAPEC attack patterns", async () => {
  const [advisory] = await db
    .select({ id: schema.advisories.id })
    .from(schema.advisories)
    .where(eq(schema.advisories.displayId, "S-5"));
  const advisoryId = advisory?.id ?? 0;
  await db
    .insert(schema.advisoryWeaknesses)
    .values({ advisoryId, cweId: "CWE-79", sources: ["nvd"] });
  await db.insert(schema.capecEntries).values([
    { id: "CAPEC-591", name: "Reflected XSS", description: "", cweIds: ["CWE-79"] },
    { id: "CAPEC-63", name: "Cross-Site Scripting (XSS)", description: "", cweIds: ["CWE-79"] },
    { id: "CAPEC-66", name: "SQL Injection", description: "", cweIds: ["CWE-89"] },
  ]);
  await store("msrc", "CVE-2026-0001", {
    documentId: "2026-Dec",
    vulnerability: {
      CVE: "CVE-2026-0001",
      Remediations: [
        { Type: 2, URL: "https://support.microsoft.com/kb", ProductID: ["1"], FixedBuild: "1.2" },
      ],
    },
    products: [{ productId: "1", name: "Windows 11" }],
  });
  // The same CVE in a later month repeats the same fix.
  await store("msrc", "2027-Jan/CVE-2026-0001", {
    documentId: "2027-Jan",
    vulnerability: {
      CVE: "CVE-2026-0001",
      Remediations: [
        { Type: 2, URL: "https://support.microsoft.com/kb", ProductID: ["1"], FixedBuild: "1.2" },
      ],
    },
    products: [{ productId: "1", name: "Windows 11" }],
  });
  await db
    .update(schema.sourceRecords)
    .set({ advisoryId })
    .where(eq(schema.sourceRecords.sourceId, "msrc"));

  const page = (await get("/api/advisories/S-5")).body as AdvisoryPageResponse;
  expect(page.weaknesses[0]?.attackPatterns).toEqual([
    { capecId: "CAPEC-63", name: "Cross-Site Scripting (XSS)" },
    { capecId: "CAPEC-591", name: "Reflected XSS" },
  ]);
  expect(page.remediations).toEqual([
    {
      sourceId: "msrc",
      kind: "vendor-fix",
      details: "Fixed build 1.2",
      url: "https://support.microsoft.com/kb",
      products: ["Windows 11"],
    },
  ]);
});

describe("GET /api/threat-profiles", () => {
  beforeAll(async () => {
    await registerSource(db, { id: "mitre-attack", route: "dataset" });
    const [group, tool] = await db
      .insert(schema.threatProfiles)
      .values([
        {
          kind: "actor",
          sourceId: "mitre-attack",
          externalId: "G0007",
          name: "APT28",
          description: "A group.",
        },
        {
          kind: "tool",
          sourceId: "mitre-attack",
          externalId: "S0002",
          name: "Mimikatz",
          description: "",
        },
      ])
      .returning({ id: schema.threatProfiles.id });
    await db
      .insert(schema.threatProfileAliases)
      .values({ profileId: group?.id ?? 0, alias: "Fancy Bear" });
    await db.insert(schema.threatRelations).values({
      fromId: group?.id ?? 0,
      toId: tool?.id ?? 0,
      type: "uses",
      sourceId: "mitre-attack",
      claim: "reported",
    });
  });

  test("lists profiles by name, filtered by kind", async () => {
    const all = await get("/api/threat-profiles");
    expect(all.status).toBe(200);
    expect((all.body as { items: { name: string }[] }).items.map((i) => i.name)).toEqual([
      "APT28",
      "Mimikatz",
    ]);
    const tools = await get("/api/threat-profiles?kind=tool");
    expect((tools.body as { items: unknown[] }).items).toEqual([
      {
        kind: "tool",
        sourceId: "mitre-attack",
        externalId: "S0002",
        name: "Mimikatz",
        aliases: [],
        advisoryCount: 0,
      },
    ]);
    // Aliases come along, so the list can find APT28 by "Fancy Bear".
    expect((all.body as { items: { aliases: string[] }[] }).items[0]?.aliases).toEqual([
      "Fancy Bear",
    ]);
    expect((await get("/api/threat-profiles?kind=planet")).status).toBe(400);
  });

  test("one profile has its aliases, relations both ways, link and our own attribution", async () => {
    const { status, body } = await get("/api/threat-profiles/mitre-attack/G0007");
    expect(status).toBe(200);
    expect(body).toMatchObject({
      name: "APT28",
      url: "https://attack.mitre.org/groups/G0007",
      aliases: ["Fancy Bear"],
      sourceModifiedAt: null,
      attribution: { name: "MITRE ATT&CK®" },
      relations: [
        { type: "uses", direction: "out", claim: "reported", profile: { externalId: "S0002" } },
      ],
    });
    const tool = await get("/api/threat-profiles/mitre-attack/S0002");
    expect(tool.body).toMatchObject({
      relations: [{ direction: "in", profile: { externalId: "G0007" } }],
    });
    expect((await get("/api/threat-profiles/mitre-attack/G9999")).status).toBe(404);
    expect((await get("/api/threat-profiles/mitre-attack/%3Cx%3E")).status).toBe(400);
  });
});

// Last in the file: these Bulletins would change the unscoped lists above.
describe("Category feeds", () => {
  const CISA = "https://www.cisa.gov/news.xml";
  const OUTLET = "https://news.example.org/feed";

  test("a Category's Bulletins include its own feeds', with no Product and only the excerpt the terms allow", async () => {
    await loadCatalog(
      db,
      parseCatalogYaml(`
categories:
  - name: Gov news
    kind: feed
    feeds:
      - url: ${CISA}
        publisher: CISA
        publisher-kind: official
        terms:
          terms-url: https://www.cisa.gov/notification
          credit: Alerts and news from CISA.
          store: full
          display: excerpt
          redistribute: allowed
          commercial: allowed
          logos: not-allowed
          reviewed-at: "2026-12-24"
          review: reviewed
      - url: ${OUTLET}
        publisher: Example News
        publisher-kind: outlet
`),
    );
    for (const url of [CISA, OUTLET])
      await registerSource(db, { id: feedSourceId(url), route: "feed" });
    await db.insert(schema.bulletins).values([
      {
        sourceId: feedSourceId(CISA),
        externalId: "n1",
        title: "CISA releases a guide",
        url: "https://www.cisa.gov/news/guide",
        summary: "x".repeat(400),
        publishedAt: new Date("2026-12-20T00:00:00Z"),
      },
      {
        sourceId: feedSourceId(OUTLET),
        externalId: "n2",
        title: "An outlet's story",
        url: "https://news.example.org/story",
        summary: "The outlet's own words.",
        publishedAt: new Date("2026-12-19T00:00:00Z"),
      },
    ]);

    const list = (await get("/api/bulletins?category=gov-news")).body as BulletinListResponse;
    expect(list.items).toEqual([
      {
        title: "CISA releases a guide",
        url: "https://www.cisa.gov/news/guide",
        summary: `${"x".repeat(279)}…`,
        publishedAt: "2026-12-20T00:00:00.000Z" as never,
        product: null,
        source: { id: feedSourceId(CISA), name: "CISA", publisherKind: "official" },
      },
      {
        title: "An outlet's story",
        url: "https://news.example.org/story",
        // Terms not read: title, publisher, date and link only.
        summary: "",
        publishedAt: "2026-12-19T00:00:00.000Z" as never,
        product: null,
        source: { id: feedSourceId(OUTLET), name: "Example News", publisherKind: "outlet" },
      },
    ]);

    const page = (await get("/api/categories/gov-news")).body as CategoryPageResponse;
    expect(page.feeds).toEqual([
      { url: CISA, publisher: "CISA", publisherKind: "official" },
      { url: OUTLET, publisher: "Example News", publisherKind: "outlet" },
    ]);
    const sources = (await get("/api/sources")).body as { items: { id: string; terms: unknown }[] };
    expect(sources.items.find((s) => s.id === feedSourceId(CISA))?.terms).toMatchObject({
      review: "reviewed",
      display: "excerpt",
    });
  });

  test("one link from two feeds shows once; Breaking and an Advisory's news filter it", async () => {
    const hourAgo = new Date(Date.now() - 3_600_000);
    await db.insert(schema.bulletins).values([
      {
        sourceId: feedSourceId(OUTLET),
        externalId: "n3",
        title: "The guide, again",
        url: "https://www.cisa.gov/news/guide?utm_source=rss",
        linkKey: "https://www.cisa.gov/news/guide",
        publishedAt: new Date("2026-12-20T01:00:00Z"),
      },
      {
        sourceId: feedSourceId(CISA),
        externalId: "n4",
        title: "CISA warns of CVE-2024-4577",
        url: "https://www.cisa.gov/news/php",
        linkKey: "https://www.cisa.gov/news/php",
        aliases: ["CVE-2024-4577"],
        publishedAt: hourAgo,
      },
      {
        sourceId: feedSourceId(OUTLET),
        externalId: "n5",
        title: "Outlet on the PHP bug",
        url: "https://news.example.org/php",
        linkKey: "https://news.example.org/php",
        aliases: ["CVE-2024-4577"],
        publishedAt: new Date(hourAgo.getTime() - 3_600_000),
      },
    ]);
    // n1 has no link key, so give it the key n3 shares; n1 was stored first and is kept.
    await db
      .update(schema.bulletins)
      .set({ linkKey: "https://www.cisa.gov/news/guide" })
      .where(eq(schema.bulletins.externalId, "n1"));
    const titles = async (q: string) =>
      ((await get(`/api/bulletins${q}`)).body as BulletinListResponse).items.map((b) => b.title);

    expect(await titles("?category=gov-news")).toEqual([
      "CISA warns of CVE-2024-4577",
      "Outlet on the PHP bug",
      "CISA releases a guide",
      "An outlet's story",
    ]);
    // Official and vendor items of the last 24 hours only.
    expect(await titles("?breaking=true")).toEqual(["CISA warns of CVE-2024-4577"]);
    // By its display ID or any Alias.
    expect(await titles("?advisory=CVE-2024-4577")).toEqual([
      "CISA warns of CVE-2024-4577",
      "Outlet on the PHP bug",
    ]);
    expect(await titles("?advisory=GHSA-x7p5-p2c9-phvg")).toEqual([]);
    expect(await titles("?advisory=CVE-1999-0001")).toEqual([]);
    await expectInvalid("/api/bulletins?breaking=yes", ["breaking"]);
    // Its card counts its feeds' Bulletins, the shared link once.
    const cards = (await get("/api/categories")).body as CategoryListResponse;
    expect(cards.items.find((c) => c.slug === "gov-news")?.feedItemCount).toBe(4);
    // An Advisory in a list counts the Bulletins that name it.
    const list = (await get("/api/advisories?product=php")).body as AdvisoryListResponse;
    expect(list.items.find((a) => a.id === "CVE-2024-4577")?.bulletinCount).toBe(2);
    // The CSV export walks the list uncounted, and has no such column: never counted for it.
    const walked = await readAdvisoryList(db, { product: ["php"], limit: 50 }, { counted: false });
    expect(walked.items.find((a) => a.id === "CVE-2024-4577")?.bulletinCount).toBe(0);
  });

  test("a group Category's Bulletins include the feeds of the Categories under it", async () => {
    await db
      .insert(schema.categories)
      .values({ slug: "all-news", name: "All news", section: true });
    const idOf = async (slug: string) =>
      (
        await db
          .select({ id: schema.categories.id })
          .from(schema.categories)
          .where(eq(schema.categories.slug, slug))
      )[0]?.id ?? 0;
    await db
      .insert(schema.categoryParents)
      .values({ childId: await idOf("gov-news"), parentId: await idOf("all-news") });
    try {
      const titles = async (q: string) =>
        ((await get(`/api/bulletins${q}`)).body as BulletinListResponse).items.map((b) => b.title);
      expect(await titles("?category=all-news")).toEqual(await titles("?category=gov-news"));
      expect((await titles("?category=all-news")).length).toBeGreaterThan(0);
    } finally {
      await db.delete(schema.categories).where(eq(schema.categories.slug, "all-news"));
    }
  });
});

describe("package ecosystems", () => {
  test("GET /api/ecosystems counts the Advisories naming a package in each", async () => {
    const { status, body } = await get("/api/ecosystems");
    expect(status).toBe(200);
    expect(body as unknown).toEqual({
      items: [
        {
          name: "Packagist",
          advisoryCount: 1,
          exploitedCount: 0,
          packageCount: 1,
          bySeverity: { ...NO_SEVERITIES, medium: 1 },
          newestAt: "2021-01-19T19:41:37.000Z",
        },
      ],
    });
  });

  test("GET /api/ecosystems/:name/packages lists its packages, newest first", async () => {
    expect((await get("/api/ecosystems/Packagist/packages")).body).toEqual({
      items: [
        {
          name: "laravel/framework",
          advisoryCount: 1,
          bySeverity: { ...NO_SEVERITIES, medium: 1 },
          newestAt: "2021-01-19T19:41:37.000Z",
        },
      ],
      total: 1,
    } as never);
    await expectNotFound("/api/ecosystems/npm/packages");
    await expectInvalid("/api/ecosystems/pypi/packages", ["name"]);
  });

  test("?package= keeps the Advisories naming that package of the ecosystem", async () => {
    expect(await listIds("?ecosystem=Packagist&package=laravel%2Fframework")).toEqual([
      "CVE-2021-21263",
    ]);
    expect(await listIds("?ecosystem=Packagist&package=laravel")).toEqual([]);
  });

  test("?ecosystem= lists its Advisories, alone or with a Product", async () => {
    expect(await listIds("?ecosystem=Packagist")).toEqual(["CVE-2021-21263"]);
    expect(await listIds("?ecosystem=Packagist&severity=critical")).toEqual([]);
    expect(await listIds("?ecosystem=npm")).toEqual([]);
    await expectInvalid("/api/advisories?ecosystem=pypi", ["ecosystem"]);
  });
});

describe("GET /api/bulletins?publisher=", () => {
  test("keeps only Bulletins from that kind of publisher", async () => {
    const titles = async (q: string) =>
      ((await get(`/api/bulletins${q}`)).body as BulletinListResponse).items.map((b) => b.title);
    expect((await titles("")).length).toBeGreaterThan(0);
    const official = await titles("?publisher=official");
    expect(official).toContain("CISA releases a guide");
    // The php.net feed names no publisher kind, so any kind leaves it out.
    expect(official).not.toContain("PHP 8.4.1 released");
    const outlets = await titles("?publisher=outlet");
    expect(outlets).toContain("An outlet's story");
    expect(outlets).not.toContain("CISA releases a guide");
    await expectInvalid("/api/bulletins?publisher=blog", ["publisher"]);
  });

  test("GET /api/bulletins/publishers names only the kinds that have posted", async () => {
    const { items } = (await get("/api/bulletins/publishers")).body as { items: string[] };
    expect(items).toContain("official");
    expect(items).toContain("outlet");
    for (const kind of items) {
      const list = (await get(`/api/bulletins?publisher=${kind}`)).body as BulletinListResponse;
      expect(list.items.length).toBeGreaterThan(0);
    }
    expect(items.length).toBeLessThan(5);
  });
});

describe("Atom feeds", () => {
  const feed = async (path: string) => {
    const res = await app.request(path);
    return { status: res.status, type: res.headers.get("content-type"), xml: await res.text() };
  };

  test("a Product's feed lists its Advisories as escaped Atom entries", async () => {
    const { status, type, xml } = await feed("/feeds/products/php.atom");
    expect(status).toBe(200);
    expect(type).toBe("application/atom+xml; charset=utf-8");
    expect(xml).toStartWith('<?xml version="1.0" encoding="utf-8"?>');
    expect(xml).toContain('<title type="text">Advisories for PHP | ');
    expect(xml).toContain("/advisories/CVE-2024-4577</id>");
  });

  test("the Exploited feed and a Vendor's feed", async () => {
    const exploited = (await feed("/feeds/exploited.atom")).xml;
    expect(exploited).toContain("Known to be exploited since");
    // Its page is a page that exists: the home list's exploited filter.
    expect(exploited).toMatch(/<link rel="alternate" [^>]*href="[^"]*\/exploited"/);
    const vendor = await feed("/feeds/vendors/wordpress.atom");
    expect(vendor.status).toBe(200);
    expect(vendor.xml).toContain("/advisories/S-1</id>");
  });

  test("an ecosystem's feed lists the Advisories naming its packages", async () => {
    const { status, xml } = await feed("/feeds/ecosystems/Packagist.atom");
    expect(status).toBe(200);
    expect(xml).toContain('<title type="text">Advisories for Packagist packages | ');
    expect(xml).toContain("/advisories/CVE-2021-21263</id>");
    expect((await feed("/feeds/ecosystems/npm.atom")).status).toBe(404);
    expect((await feed("/feeds/ecosystems/pypi.atom")).status).toBe(404);
  });

  test("unknown or malformed slugs are 404", async () => {
    for (const path of [
      "/feeds/products/nope.atom",
      "/feeds/products/php",
      "/feeds/vendors/%3Cx%3E.atom",
    ]) {
      expect((await feed(path)).status).toBe(404);
    }
  });
});
