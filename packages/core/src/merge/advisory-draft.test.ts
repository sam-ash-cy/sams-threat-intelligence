import { describe, expect, test } from "bun:test";
import { aDraft, pkg } from "@sti/testing";
import {
  ADVISORY_DRAFT_LIMITS,
  checkAdvisoryDraft,
  fitAdvisoryDraftToLimits,
  InvalidAdvisoryDraftError,
} from "./advisory-draft.ts";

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
      "an unknown reference type",
      (d) => ({ ...d, references: [{ url: "https://x.test", type: "fix" }] }),
      `invalid "references.0.type"`,
    ],
    [
      "too many references",
      (d) => ({ ...d, references: Array(1_001).fill({ url: "https://x.test", type: "other" }) }),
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

describe("fitAdvisoryDraftToLimits", () => {
  test("a date past year 9999 becomes unknown", () => {
    const far = new Date("+010000-01-01T00:00:00Z");
    const fitted = fitAdvisoryDraftToLimits({
      ...valid(),
      publishedAt: far,
      modifiedAt: far,
      exploitedAt: far,
    });
    expect([fitted.publishedAt, fitted.modifiedAt, fitted.exploitedAt]).toEqual([null, null, null]);
  });

  test("a draft over every limit is trimmed, not lost, and then passes the check", () => {
    const L = ADVISORY_DRAFT_LIMITS;
    const many = <T>(n: number, f: (i: number) => T): T[] =>
      Array.from({ length: n }, (_, i) => f(i));
    const cpe = (i: number) => ({
      identifier: { kind: "cpe" as const, cpe: `cpe:2.3:o:linux:linux_kernel:5.${i}` },
      versions: null,
    });
    const big = {
      ...valid(),
      aliases: [
        "CVE-2024-0001",
        "CVE-2024-0001",
        "x".repeat(L.aliasLength + 1),
        ...many(L.aliases, (i) => `A-${i}`),
      ],
      title: "t".repeat(L.titleLength + 5),
      description: "d".repeat(L.descriptionLength + 5),
      scores: many(L.scores + 3, () => ({ version: "3.1" as const, score: 5, vector: null })),
      // NVD repeats the same match across configurations.
      affected: [
        cpe(0),
        cpe(0),
        { identifier: { kind: "cpe" as const, cpe: "" }, versions: null },
        ...many(L.affected, (i) => String(i)).map((_, i) => cpe(i + 1)),
      ],
      references: [
        { url: "https://e.x/1", type: "other" as const },
        { url: " https://e.x/1", type: "patch" as const },
        { url: `https://e.x/${"r".repeat(L.referenceLength)}`, type: "other" as const },
        ...many(L.references, (i) => ({ url: `https://e.x/${i}`, type: "other" as const })),
      ],
    };
    const fitted = checkAdvisoryDraft(fitAdvisoryDraftToLimits(big), "nvd");
    expect(fitted.aliases).toHaveLength(L.aliases);
    expect(fitted.aliases.slice(0, 2)).toEqual(["CVE-2024-0001", "A-0"]);
    expect(fitted.title).toHaveLength(L.titleLength);
    expect(fitted.description).toHaveLength(L.descriptionLength);
    expect(fitted.scores).toHaveLength(L.scores);
    expect(fitted.affected).toHaveLength(L.affected);
    expect(fitted.affected[1]).toEqual(cpe(1));
    expect(fitted.references).toHaveLength(L.references);
    // A URL listed twice keeps its strongest type.
    expect(fitted.references.slice(0, 2)).toEqual([
      { url: "https://e.x/1", type: "patch" },
      { url: "https://e.x/0", type: "other" },
    ]);
  });

  test("leaves a draft within the limits as it is", () => {
    expect(fitAdvisoryDraftToLimits(valid())).toEqual(valid());
  });
});

describe("weaknesses and SSVC in a draft (ADR-0044)", () => {
  test("refuses an unknown SSVC value or a malformed CWE ID", () => {
    const ssvc = {
      exploitation: "maybe",
      automatable: null,
      technicalImpact: null,
      assessedAt: null,
    };
    expect(() => checkAdvisoryDraft({ ...valid(), ssvc }, "osv")).toThrow(
      InvalidAdvisoryDraftError,
    );
    expect(() =>
      checkAdvisoryDraft({ ...valid(), weaknesses: [{ cweId: "NVD-CWE-Other" }] }, "osv"),
    ).toThrow(InvalidAdvisoryDraftError);
  });

  test("fitting drops malformed CWE IDs and duplicates", () => {
    const draft = aDraft("nvd")
      .withWeaknesses("CWE-79", "CWE-79", "nope", { cweId: "CWE-79", fromCisaAdp: true })
      .buildDraft();
    expect(fitAdvisoryDraftToLimits(draft).weaknesses).toEqual([
      { cweId: "CWE-79" },
      { cweId: "CWE-79", fromCisaAdp: true },
    ]);
  });
});

describe("vendor remediations in a draft (ADR-0046)", () => {
  test("fitting keeps only web links, cuts long details and drops blank product names", () => {
    const draft = {
      ...valid(),
      remediations: [
        {
          kind: "vendor-fix" as const,
          details: "x".repeat(6_000),
          url: "javascript:alert(1)",
          products: ["Router X", " ", "Router X"],
        },
      ],
    };
    const [fitted] = fitAdvisoryDraftToLimits(draft).remediations ?? [];
    expect(fitted?.url).toBeNull();
    expect(fitted?.details?.length).toBe(5_000);
    expect(fitted?.products).toEqual(["Router X"]);
    expect(checkAdvisoryDraft(fitAdvisoryDraftToLimits(draft), "msrc").remediations).toHaveLength(
      1,
    );
  });

  test("refuses an unknown remediation kind", () => {
    const remediations = [{ kind: "pray", details: null, url: null, products: [] }];
    expect(() => checkAdvisoryDraft({ ...valid(), remediations }, "msrc")).toThrow(
      InvalidAdvisoryDraftError,
    );
  });
});
