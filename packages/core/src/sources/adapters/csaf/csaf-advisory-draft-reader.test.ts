import { expect, test } from "bun:test";
import { checkAdvisoryDraft, type StoredSourceRecord } from "../../../merge/advisory-draft.ts";
import {
  cisaIcsCsafAdvisoryDraftReader,
  siemensCsafAdvisoryDraftReader,
} from "./csaf-advisory-draft-reader.ts";
import icsa from "./fixtures/icsa-26-349-02.json" with { type: "json" };
import ssa from "./fixtures/ssa-810379.json" with { type: "json" };
import { readCsafDocument } from "./read-csaf-document.ts";

function recordsOf(json: unknown, sourceId: string): StoredSourceRecord[] {
  const reading = readCsafDocument(json);
  if (reading.kind !== "records") throw new Error(reading.kind);
  return reading.records.map((payload) => ({
    sourceId,
    externalId: "x",
    payload,
    modifiedAt: null,
  }));
}

test("reads a Siemens advisory: the CVE as the only Alias, scores, CWE and the advisory's own links", () => {
  const reader = siemensCsafAdvisoryDraftReader;
  const [record] = recordsOf(ssa, reader.sourceId);
  const draft = checkAdvisoryDraft(reader.read(record as StoredSourceRecord), reader.sourceId);
  expect(reader.origin).toBe("other");
  expect(draft.aliases).toEqual(["CVE-2026-114938"]);
  expect(draft.title).toBe("SSA-810379: Java4Shell Vulnerability in Siemens Products");
  expect(draft.description).toStartWith("Vulnerability in the Oracle Java SE");
  expect(draft.scores[0]).toEqual({
    version: "3.1",
    score: 8.1,
    vector: "CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:H",
  });
  expect(draft.weaknesses).toEqual([{ cweId: "CWE-122" }]);
  expect(draft.publishedAt?.toISOString()).toBe("2026-11-19T00:00:00.000Z");
  expect(draft.references).toContainEqual({
    url: "https://cert-portal.siemens.com/productcert/html/ssa-810379.html",
    type: "advisory",
  });
  // Siemens names its products without CPEs or purls, so they give no Identifier (ADR-0046).
  expect(draft.affected).toEqual([]);
});

test("reads a CISA ICS advisory with its remediation links", () => {
  const reader = cisaIcsCsafAdvisoryDraftReader;
  const [record] = recordsOf(icsa, reader.sourceId);
  const draft = checkAdvisoryDraft(reader.read(record as StoredSourceRecord), reader.sourceId);
  expect(draft.aliases).toEqual(["CVE-2026-128787"]);
  expect(draft.description).toStartWith("Authentication Bypass Using an Alternate Path");
  expect(draft.references.map((r) => r.url)).toContain(
    "https://www.cisa.gov/news-events/ics-advisories/icsa-26-349-02",
  );
  expect(draft.weaknesses).toEqual([{ cweId: "CWE-288" }]);
});

test("reads each remediation with its kind, details, link and affected product names", () => {
  const reader = cisaIcsCsafAdvisoryDraftReader;
  const [record] = recordsOf(icsa, reader.sourceId);
  const draft = checkAdvisoryDraft(reader.read(record as StoredSourceRecord), reader.sourceId);
  const kinds = draft.remediations?.map((r) => r.kind);
  expect(kinds?.slice(0, 3)).toEqual(["no-fix-planned", "workaround", "mitigation"]);
  const [first] = draft.remediations ?? [];
  expect(first?.details).toStartWith("There are no plans to release fixed version");
  expect(first?.url).toBe(
    "https://www.mitsubishielectric.com/psirt/vulnerability/pdf/2026-008_en.pdf",
  );
  expect(first?.products.length).toBeGreaterThan(0);
});

test("turns CPEs and purls into Identifiers, and vendor-fix links into Patch references", () => {
  const reader = cisaIcsCsafAdvisoryDraftReader;
  const payload = {
    document: {
      trackingId: "T-1",
      title: "Doc",
      initialReleaseDate: "2026-12-01T00:00:00Z",
      currentReleaseDate: "2026-12-02T00:00:00Z",
      references: [],
    },
    vulnerability: {
      cve: "CVE-2026-0001",
      remediations: [
        { category: "vendor_fix", url: "https://vendor.test/fix", product_ids: ["A"] },
      ],
      scores: [{ cvss_v3: { version: "3.1", baseScore: 11, vectorString: "x" } }],
    },
    products: [
      { productId: "A", name: "App 1", cpe: "cpe:2.3:a:vendor:app:1:*:*:*:*:*:*:*" },
      { productId: "B", name: "lib 2", purl: "pkg:pypi/lib@2" },
      { productId: "C", name: "Only a name" },
    ],
  };
  const draft = reader.read({
    sourceId: reader.sourceId,
    externalId: "x",
    payload,
    modifiedAt: null,
  });
  expect(draft?.affected).toEqual([
    { identifier: { kind: "cpe", cpe: "cpe:2.3:a:vendor:app:1:*:*:*:*:*:*:*" }, versions: "App 1" },
    { identifier: { kind: "package", ecosystem: "PyPI", name: "lib" }, versions: "lib 2" },
  ]);
  expect(draft?.references).toEqual([{ url: "https://vendor.test/fix", type: "patch" }]);
  expect(draft?.remediations).toEqual([
    { kind: "vendor-fix", details: null, url: "https://vendor.test/fix", products: ["App 1"] },
  ]);
  // A score out of range is not read.
  expect(draft?.scores).toEqual([]);
  expect(draft?.title).toBe("Doc");
});

test("refuses a payload of the wrong shape", () => {
  const reader = siemensCsafAdvisoryDraftReader;
  expect(() =>
    reader.read({
      sourceId: reader.sourceId,
      externalId: "x",
      payload: { nope: 1 },
      modifiedAt: null,
    }),
  ).toThrow();
});
