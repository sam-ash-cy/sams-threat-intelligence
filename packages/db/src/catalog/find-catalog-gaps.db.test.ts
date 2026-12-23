import { afterAll, expect, test } from "bun:test";
import { aCatalog, aProduct, aVendor, cpe } from "@sti/testing";
import { eq } from "drizzle-orm";
import { schema } from "../index.ts";
import type { Database } from "../open-db.ts";
import { createTestDb } from "../test-database.ts";
import { findCatalogGaps } from "./find-catalog-gaps.ts";
import { loadCatalog } from "./load-catalog-into-db.ts";

const handle = await createTestDb();
const db: Database = handle.db;
afterAll(() => handle.close());

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

async function addCve(
  displayId: string,
  publishedAt: Date,
  affected: object[],
  matchedProduct?: string,
): Promise<void> {
  const [row] = await db
    .insert(schema.advisories)
    .values({ displayId, title: `${displayId} title`, publishedAt, affected })
    .returning({ id: schema.advisories.id });
  if (matchedProduct === undefined) return;
  const [product] = await db
    .select({ id: schema.products.id })
    .from(schema.products)
    .where(eq(schema.products.slug, matchedProduct));
  await db
    .insert(schema.advisoryProducts)
    .values({ advisoryId: row?.id ?? 0, productId: product?.id ?? 0, tier: "exact" });
}

test("lists recent CVEs naming a known Vendor that matched none of its Products", async () => {
  await loadCatalog(
    db,
    aCatalog()
      .withVendor(
        aVendor()
          .named("Fortinet")
          .knownAs(
            { kind: "cpe-vendor", value: "fortinet" },
            { kind: "cve-vendor", value: "Fortinet, Inc." },
          ),
      )
      .withProduct(
        aProduct()
          .named("FortiOS")
          .withSlug("fortios")
          .byVendor("fortinet")
          .withIdentifier(cpe("cpe:2.3:o:fortinet:fortios")),
        aProduct()
          .named("FortiGate cloud")
          .withSlug("fortigate-cloud")
          .withIdentifier(cpe("cpe:2.3:a:fortinet:fortigate_cloud")),
      )
      .build(),
  );
  const fortiweb = {
    identifier: { kind: "cpe", cpe: "cpe:2.3:a:fortinet:fortiweb:7.0:*:*:*:*:*:*:*" },
    versions: null,
  };
  await addCve("CVE-2026-0001", daysAgo(1), [fortiweb]);
  await addCve("CVE-2026-0002", daysAgo(2), [
    {
      identifier: { kind: "cve-name", vendor: "fortinet inc", product: "FortiManager" },
      versions: null,
    },
  ]);
  // Matched to FortiOS: not a gap.
  await addCve(
    "CVE-2026-0003",
    daysAgo(1),
    [{ identifier: { kind: "cpe", cpe: "cpe:2.3:o:fortinet:fortios:7.2" }, versions: null }],
    "fortios",
  );
  // Matched to a Product with no Vendor: it may be Fortinet's, so not a gap either.
  await addCve(
    "CVE-2026-0006",
    daysAgo(1),
    [{ identifier: { kind: "cpe", cpe: "cpe:2.3:a:fortinet:fortigate_cloud:1" }, versions: null }],
    "fortigate-cloud",
  );
  // Too old, unknown vendor, not a CVE: left out.
  await addCve("CVE-2025-0004", daysAgo(200), [fortiweb]);
  await addCve("CVE-2026-0005", daysAgo(1), [
    { identifier: { kind: "cpe", cpe: "cpe:2.3:a:acme:widget" }, versions: null },
  ]);
  await addCve("GHSA-xxxx-yyyy-zzzz", daysAgo(1), [fortiweb]);

  const gaps = await findCatalogGaps(db, { since: daysAgo(90) });
  expect(gaps).toEqual([
    {
      vendor: { slug: "fortinet", name: "Fortinet" },
      advisories: [
        expect.objectContaining({ displayId: "CVE-2026-0001", products: ["fortiweb"] }),
        expect.objectContaining({ displayId: "CVE-2026-0002", products: ["FortiManager"] }),
      ],
    },
  ]);
});
