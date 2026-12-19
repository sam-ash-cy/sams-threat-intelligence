import { describe, expect, test } from "bun:test";
import { aDraft, pkg } from "@sti/testing";
import { checkAdvisoryDraft, InvalidAdvisoryDraftError } from "./advisory-draft.ts";

const valid = () =>
  aDraft("osv")
    .withAliases("GHSA-2222-3333-4444")
    .titled("A title")
    .scored("3.1", 7.5, { vector: "CVSS:3.1/AV:N" })
    .published("2024-01-01T00:00:00Z")
    .affecting(pkg("Packagist", "laravel/framework"), [{ introduced: "0" }])
    .withReferences("https://example.com/x")
    .buildDraft();

describe("checkAdvisoryDraft", () => {
  test("accepts a well-formed draft and returns it", () => {
    expect(checkAdvisoryDraft(valid(), "osv")).toEqual(valid());
  });

  test.each<[string, (d: Record<string, unknown>) => unknown, string]>([
    ["no aliases", (d) => ({ ...d, aliases: [] }), `invalid "aliases"`],
    ["a blank alias", (d) => ({ ...d, aliases: ["  "] }), `invalid "aliases.0"`],
    [
      "a score over 10",
      (d) => ({ ...d, scores: [{ version: "3.1", score: 11, vector: null }] }),
      `invalid "scores.0.score"`,
    ],
    [
      "an unknown CVSS version",
      (d) => ({ ...d, scores: [{ version: "5.0", score: 1, vector: null }] }),
      `invalid "scores.0.version"`,
    ],
    ["an invalid date", (d) => ({ ...d, publishedAt: new Date("nope") }), `invalid "publishedAt"`],
    ["a date as a string", (d) => ({ ...d, modifiedAt: "2024-01-01" }), `invalid "modifiedAt"`],
    [
      "a keyword as affected",
      (d) => ({
        ...d,
        affected: [{ identifier: { kind: "keyword", keyword: "x" }, versions: null }],
      }),
      `invalid "affected.0.identifier.kind"`,
    ],
    ["an unknown field", (d) => ({ ...d, exploited: true }), "has unexpected fields"],
    [
      "too many references",
      (d) => ({ ...d, references: Array(1_001).fill("https://x.test") }),
      `invalid "references"`,
    ],
    ["an overlong title", (d) => ({ ...d, title: "x".repeat(2_001) }), `invalid "title"`],
    ["not an object", () => "nope", "has the wrong shape"],
  ])("rejects %s", (_name, change, message) => {
    const draft = change(valid() as unknown as Record<string, unknown>);
    expect(() => checkAdvisoryDraft(draft, "osv")).toThrow(InvalidAdvisoryDraftError);
    expect(() => checkAdvisoryDraft(draft, "osv")).toThrow(message);
  });

  test.each([
    ["a NUL in the title", { title: "a\u0000b" }],
    [
      "a lone surrogate in a version",
      { affected: [{ identifier: pkg("npm", "x"), versions: { v: "\ud800" } }] },
    ],
  ])("rejects %s, without quoting it", (_name, change) => {
    const draft = { ...valid(), ...change };
    expect(() => checkAdvisoryDraft(draft, "osv")).toThrow("text the database cannot store");
  });

  test("error messages never quote the record", () => {
    const secretish = "<script>alert(1)</script>";
    try {
      checkAdvisoryDraft({ ...valid(), aliases: [secretish.repeat(100)] }, "osv");
      throw new Error("expected a failure");
    } catch (error) {
      expect((error as Error).message).not.toContain("script");
    }
  });
});
