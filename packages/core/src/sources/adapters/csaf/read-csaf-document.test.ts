import { expect, test } from "bun:test";
import icsa from "./fixtures/icsa-26-349-02.json" with { type: "json" };
import { csafProductsById, readCsafDocument } from "./read-csaf-document.ts";

test("reads one record per CVE, with the affected products resolved", () => {
  const reading = readCsafDocument(icsa);
  if (reading.kind !== "records") throw new Error(reading.kind);
  expect(reading.trackingId).toBe("ICSA-26-349-02");
  expect(reading.records).toHaveLength(1);
  expect(reading.records[0]?.products).toEqual([
    { productId: "CSAFPID-0001", name: "Mitsubishi Electric GX Works3: vers:all/*" },
  ]);
});

test("leaves out vulnerabilities without a CVE, and reads each CVE once", () => {
  const vulnerabilities = [{ title: "no CVE" }, icsa.vulnerabilities[0], icsa.vulnerabilities[0]];
  const reading = readCsafDocument({ ...icsa, vulnerabilities });
  expect(reading.kind === "records" && reading.records.length).toBe(1);
});

test("refuses a document of the wrong shape or with an unsafe tracking ID", () => {
  expect(readCsafDocument(null).kind).toBe("invalid");
  const badId = {
    ...icsa,
    document: { ...icsa.document, tracking: { ...icsa.document.tracking, id: "a b" } },
  };
  expect(readCsafDocument(badId).kind).toBe("invalid");
});

test("finds products in branches, full product names and relationships, with their CPEs and purls", () => {
  const products = csafProductsById({
    branches: [
      {
        name: "Vendor",
        branches: [
          {
            name: "App",
            product: {
              product_id: "P1",
              name: "App 1.0",
              product_identification_helper: { cpe: "cpe:2.3:a:vendor:app:1.0:*:*:*:*:*:*:*" },
            },
          },
        ],
      },
    ],
    full_product_names: [
      { product_id: "P2", name: "lib", product_identification_helper: { purl: "pkg:npm/lib@1" } },
      { product_id: "P3" },
    ],
    relationships: [
      {
        category: "installed_on",
        product_reference: "P1",
        relates_to_product_reference: "OS",
        full_product_name: { product_id: "P1-ON-OS", name: "App 1.0 on OS" },
      },
    ],
  });
  expect([...products.values()]).toEqual([
    { productId: "P1", name: "App 1.0", cpe: "cpe:2.3:a:vendor:app:1.0:*:*:*:*:*:*:*" },
    { productId: "P2", name: "lib", purl: "pkg:npm/lib@1" },
    { productId: "P1-ON-OS", name: "App 1.0 on OS", cpe: "cpe:2.3:a:vendor:app:1.0:*:*:*:*:*:*:*" },
  ]);
});

test("stops at a product tree nested too deep", () => {
  let branches: unknown = [{ product: { product_id: "deep", name: "deep" } }];
  for (let i = 0; i < 100; i++) branches = [{ branches }];
  expect(csafProductsById({ branches }).size).toBe(0);
});

test("treats a document without a readable TLP:WHITE or CLEAR label as not public", () => {
  const withDistribution = (distribution: unknown) => ({
    ...icsa,
    document: { ...icsa.document, distribution },
  });
  for (const distribution of [undefined, {}, { tlp: { label: 5 } }, { tlp: { label: "AMBER" } }])
    expect(readCsafDocument(withDistribution(distribution)).kind).toBe("not-public");
  expect(readCsafDocument(withDistribution({ tlp: { label: "clear" } })).kind).toBe("records");
});
