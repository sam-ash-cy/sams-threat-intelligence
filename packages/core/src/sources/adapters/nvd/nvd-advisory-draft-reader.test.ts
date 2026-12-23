import { describe, expect, test } from "bun:test";
import { checkAdvisoryDraft, type StoredSourceRecord } from "../../../merge/advisory-draft.ts";
import { nvdAdvisoryDraftReader as reader } from "./nvd-advisory-draft-reader.ts";

const record = (payload: unknown, externalId = "x"): StoredSourceRecord => ({
  sourceId: reader.sourceId,
  externalId,
  payload,
  modifiedAt: null,
});
const page = (await Bun.file(`${import.meta.dir}/fixtures/cves-page-1.json`).json()) as {
  vulnerabilities: { cve: { id: string } }[];
};

describe("nvdAdvisoryDraftReader", () => {
  test("reads every recorded vulnerability into a draft that passes the check", () => {
    for (const v of page.vulnerabilities) {
      const draft = reader.read(record(v));
      expect(draft).not.toBeNull();
      checkAdvisoryDraft(draft, reader.sourceId);
      expect(draft?.aliases).toEqual([v.cve.id]);
    }
  });

  test("reads CWE IDs and drops NVD-CWE-Other", () => {
    expect(reader.read(record(page.vulnerabilities[0]))?.weaknesses).toEqual([{ cweId: "CWE-89" }]);
    expect(reader.read(record(page.vulnerabilities[1]))?.weaknesses).toEqual([]);
  });

  test("reads scores, vulnerable CPEs and UTC dates", () => {
    const draft = reader.read(record(page.vulnerabilities[0]));
    expect(draft?.scores.length).toBeGreaterThan(0);
    expect(draft?.affected.every((a) => a.identifier.kind === "cpe")).toBe(true);
    expect(draft?.publishedAt?.toISOString().endsWith("Z")).toBe(true);
    expect(draft?.references).toEqual([
      { url: "https://example-vendor.test/security/CVE-2026-10001", type: "advisory" },
    ]);
  });

  test("marks the CNA's own score, relayed as Secondary, as from the CVE record", () => {
    const draft = reader.read(
      record({
        cve: {
          id: "CVE-2026-0001",
          sourceIdentifier: "cna@example.com",
          published: "2026-01-01T00:00:00.000",
          lastModified: "2026-01-02T00:00:00.000",
          metrics: {
            cvssMetricV31: [
              {
                source: "cna@example.com",
                type: "Secondary",
                cvssData: { baseScore: 9.8, vectorString: "V" },
              },
              {
                source: "nvd@nist.gov",
                type: "Primary",
                cvssData: { baseScore: 7.5, vectorString: "W" },
              },
            ],
            cvssMetricV99: [],
          },
        },
      }),
    );
    expect(draft?.scores).toEqual([
      { version: "3.1", score: 9.8, vector: "V", fromCveRecord: true },
      { version: "3.1", score: 7.5, vector: "W" },
    ]);
  });

  test("gives null for a rejected CVE and throws on a record that is not one", () => {
    const rejected = {
      cve: {
        id: "CVE-2026-0001",
        published: "2026-01-01",
        lastModified: "2026-01-01",
        vulnStatus: "Rejected",
      },
    };
    expect(reader.read(record(rejected))).toBeNull();
    expect(() => reader.read(record({ cve: { id: "<script>" } }))).toThrow();
  });
});
