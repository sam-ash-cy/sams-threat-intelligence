import { describe, expect, test } from "bun:test";
import { checkAdvisoryDraft, type StoredSourceRecord } from "../../../merge/advisory-draft.ts";
import { githubAdvisoriesAdvisoryDraftReader as reader } from "./github-advisories-advisory-draft-reader.ts";

const record = (payload: unknown, externalId = "x"): StoredSourceRecord => ({
  sourceId: reader.sourceId,
  externalId,
  payload,
  modifiedAt: null,
});
const page = (await Bun.file(
  `${import.meta.dir}/fixtures/advisories-page-1.json`,
).json()) as Record<string, unknown>[];

describe("githubAdvisoriesAdvisoryDraftReader", () => {
  test("reads every recorded advisory into a draft that passes the check", () => {
    for (const advisory of page) checkAdvisoryDraft(reader.read(record(advisory)), reader.sourceId);
  });

  test("reads its CWE IDs, ignoring a malformed list", () => {
    expect(reader.read(record(page[0]))?.weaknesses).toEqual([{ cweId: "CWE-89" }]);
    expect(reader.read(record({ ...page[0], cwes: "nope" }))?.weaknesses).toEqual([]);
  });

  test("names packages by OSV ecosystem and the repository by owner/name", () => {
    const draft = reader.read(record(page[0]));
    expect(draft?.aliases).toContain("GHSA-2c8f-qx4m-9w3r");
    expect(draft?.aliases).toContain("CVE-2026-10001");
    expect(new Set(draft?.aliases ?? []).size).toBe(draft?.aliases.length ?? -1);
    expect(draft?.affected.map((a) => a.identifier)).toContainEqual({
      kind: "github-repo",
      repo: "example/widgets",
    });
    expect(draft?.affected[0]?.identifier).toMatchObject({
      kind: "package",
      ecosystem: "Packagist",
    });
  });

  test("reads CVSS 4 and 3, and skips GitHub's empty score", () => {
    const base = page[0] as Record<string, unknown>;
    const scored = reader.read(
      record({
        ...base,
        cvss_severities: {
          cvss_v4: { vector_string: "CVSS:4.0/AV:N", score: 9.3 },
          cvss_v3: { vector_string: "CVSS:3.0/AV:N", score: 7.5 },
        },
      }),
    );
    expect(scored?.scores).toEqual([
      { version: "4.0", score: 9.3, vector: "CVSS:4.0/AV:N" },
      { version: "3.0", score: 7.5, vector: "CVSS:3.0/AV:N" },
    ]);
    const empty = reader.read(
      record({ ...base, cvss_severities: { cvss_v3: { vector_string: null, score: 0 } } }),
    );
    expect(empty?.scores).toEqual([]);
  });

  test("gives null for a withdrawn advisory", () => {
    expect(reader.read(record({ ...page[0], withdrawn_at: "2026-12-01T00:00:00Z" }))).toBeNull();
  });
});
