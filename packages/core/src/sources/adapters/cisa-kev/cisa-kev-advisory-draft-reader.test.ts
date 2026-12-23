import { describe, expect, test } from "bun:test";
import { checkAdvisoryDraft, type StoredSourceRecord } from "../../../merge/advisory-draft.ts";
import { cisaKevAdvisoryDraftReader as reader } from "./cisa-kev-advisory-draft-reader.ts";
import { CISA_KEV_CATALOG_LIST_ID } from "./cisa-kev-source.ts";

const record = (payload: unknown, externalId = "x"): StoredSourceRecord => ({
  sourceId: reader.sourceId,
  externalId,
  payload,
  modifiedAt: null,
});
const catalog = (await Bun.file(
  `${import.meta.dir}/fixtures/known-exploited-vulnerabilities.json`,
).json()) as { vulnerabilities: { cveID: string }[] };

describe("cisaKevAdvisoryDraftReader", () => {
  test("marks every catalog entry Exploited from the day CISA added it", () => {
    for (const v of catalog.vulnerabilities) {
      const draft = checkAdvisoryDraft(reader.read(record(v, v.cveID)), reader.sourceId);
      expect(draft.aliases).toEqual([v.cveID]);
    }
    const first = reader.read(record(catalog.vulnerabilities[0]));
    expect(first?.exploitedAt?.toISOString()).toBe("2026-12-18T00:00:00.000Z");
    expect(reader.origin).toBe("kev");
  });

  test("reads known ransomware use: Known, Unknown, or no answer", () => {
    const entry = { cveID: "CVE-2026-10001", dateAdded: "2026-12-18" };
    const use = (value: unknown) =>
      reader.read(record({ ...entry, knownRansomwareCampaignUse: value }))?.knownRansomwareUse;
    expect(use("Known")).toBe(true);
    expect(use("Unknown")).toBe(false);
    expect(use(undefined)).toBeNull();
    expect(use(42)).toBeNull();
  });

  test("gives null for the catalog's CVE list record", () => {
    const list = { catalogVersion: "1", dateReleased: "2026-12-18", cveIds: ["CVE-2026-10001"] };
    expect(reader.read(record(list, CISA_KEV_CATALOG_LIST_ID))).toBeNull();
  });

  test("throws on an entry with no real CVE ID", () => {
    expect(() => reader.read(record({ cveID: "nope", dateAdded: "2026-01-01" }))).toThrow();
  });
});
