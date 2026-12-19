import { describe, expect, test } from "bun:test";
import { checkAdvisoryDraft, type StoredSourceRecord } from "../../../merge/advisory-draft.ts";
import { wordfenceAdvisoryDraftReader as reader } from "./wordfence-advisory-draft-reader.ts";

const record = (payload: unknown, externalId = "x"): StoredSourceRecord => ({
  sourceId: reader.sourceId,
  externalId,
  payload,
  modifiedAt: null,
});
const feed = (await Bun.file(`${import.meta.dir}/fixtures/production-feed.json`).json()) as Record<
  string,
  Record<string, unknown>
>;
const entries = Object.values(feed);
const byId = (prefix: string) => entries.find((e) => String(e["id"]).startsWith(prefix));

describe("wordfenceAdvisoryDraftReader", () => {
  test("reads every recorded entry into a draft that passes the check", () => {
    for (const entry of entries) checkAdvisoryDraft(reader.read(record(entry)), reader.sourceId);
  });

  test("names plugins, themes and WordPress core", () => {
    const kinds = entries.flatMap(
      (e) => reader.read(record(e))?.affected.map((a) => a.identifier) ?? [],
    );
    expect(kinds).toContainEqual({ kind: "wordpress-plugin", slug: "elementor" });
    expect(kinds).toContainEqual({ kind: "wordpress-theme", slug: "astra" });
    expect(kinds).toContainEqual({
      kind: "cpe",
      cpe: "cpe:2.3:a:wordpress:wordpress:*:*:*:*:*:*:*:*",
    });
  });

  test("reads the CVE alias, CVSS score and UTC dates", () => {
    const draft = reader.read(record(byId("0b1c2d3e")));
    expect(draft?.aliases).toEqual(["0b1c2d3e-4f50-4a61-8b72-93a4b5c6d7e8", "CVE-2026-50110"]);
    expect(draft?.scores).toEqual([
      { version: "3.1", score: 6.4, vector: "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:C/C:L/I:L/A:N" },
    ]);
    expect(draft?.publishedAt?.toISOString()).toBe("2026-12-09T14:05:09.000Z");
    expect(reader.read(record(byId("1c2d3e4f")))?.aliases).toHaveLength(1);
  });

  test("uses the published date when there is no update, and gives null for informational entries", () => {
    const astra = reader.read(record(byId("3e4f5061")));
    expect(astra?.modifiedAt).toEqual(astra?.publishedAt ?? null);
    expect(reader.read(record({ ...byId("0b1c2d3e"), informational: true }))).toBeNull();
  });
});
