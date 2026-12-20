import { describe, expect, test } from "bun:test";
import { checkAdvisoryDraft, type StoredSourceRecord } from "../../../merge/advisory-draft.ts";
import { osvAdvisoryDraftReader as reader } from "./osv-advisory-draft-reader.ts";

const record = (payload: unknown, externalId = "x"): StoredSourceRecord => ({
  sourceId: reader.sourceId,
  externalId,
  payload,
  modifiedAt: null,
});
const vuln = await Bun.file(`${import.meta.dir}/fixtures/vuln-DRUPAL-CORE-2018-002.json`).json();

describe("osvAdvisoryDraftReader", () => {
  test("reads the id and aliases, never related, and the affected package", () => {
    const draft = checkAdvisoryDraft(reader.read(record(vuln)), reader.sourceId);
    expect(draft.aliases).toEqual(["DRUPAL-CORE-2018-002", "CVE-2018-7600", "GHSA-7fh9-933g-885p"]);
    expect(draft.affected[0]?.identifier).toEqual({
      kind: "package",
      ecosystem: "Packagist",
      name: "drupal/core",
    });
  });

  test("drops the release from an ecosystem such as Debian:12", () => {
    const draft = reader.read(
      record({ id: "DSA-1", affected: [{ package: { ecosystem: "Debian:12", name: "php8.2" } }] }),
    );
    expect(draft?.affected[0]?.identifier).toMatchObject({ ecosystem: "Debian" });
  });

  test("types references by OSV type; an unknown or malformed type is Other", () => {
    const draft = checkAdvisoryDraft(
      reader.read(
        record({
          id: "X-1",
          references: [
            { type: "FIX", url: "https://a.test/fix" },
            { type: "EVIDENCE", url: "https://a.test/poc" },
            { type: 7, url: "https://a.test/odd" },
          ],
        }),
      ),
      reader.sourceId,
    );
    expect(draft.references).toEqual([
      { url: "https://a.test/fix", type: "patch" },
      { url: "https://a.test/poc", type: "exploit" },
      { url: "https://a.test/odd", type: "other" },
    ]);
    expect(reader.read(record(vuln))?.references[0]?.type).toBe("other");
  });

  test("gives null for a withdrawn record", () => {
    expect(reader.read(record({ ...vuln, withdrawn: "2026-01-01T00:00:00Z" }))).toBeNull();
  });
});
