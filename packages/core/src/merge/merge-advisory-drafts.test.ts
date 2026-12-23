import { describe, expect, test } from "bun:test";
import { aDraft, cpe, cveName, pkg } from "@sti/testing";
import type { Severity } from "../domain/advisory.ts";
import type { CvssVersion, SourcedAdvisoryDraft } from "./advisory-draft.ts";
import {
  chooseScore,
  cleanText,
  firstSentence,
  type MergedAdvisory,
  mergeAdvisoryDrafts,
} from "./merge-advisory-drafts.ts";

const only = (drafts: SourcedAdvisoryDraft[]): MergedAdvisory => {
  const result = mergeAdvisoryDrafts(drafts);
  expect(result.conflicts).toEqual([]);
  expect(result.advisories).toHaveLength(1);
  return result.advisories[0] as MergedAdvisory;
};

describe("merging by Alias", () => {
  test.each<[string, () => SourcedAdvisoryDraft[], string[][]]>([
    [
      "the same CVE from three Sources is one Advisory",
      () => [
        aDraft("cve-record").withAliases("CVE-2024-4577").build(),
        aDraft("nvd").withAliases("CVE-2024-4577").build(),
        aDraft("kev").withAliases("cve-2024-4577").build(),
      ],
      [["CVE-2024-4577"]],
    ],
    [
      "a GHSA with a CVE alias joins the CVE's Advisory",
      () => [
        aDraft("nvd").withAliases("CVE-2021-3129").build(),
        aDraft("github").withAliases("GHSA-JFH8-C2JP-5V3Q", "CVE-2021-3129").build(),
      ],
      [["CVE-2021-3129", "GHSA-jfh8-c2jp-5v3q"]],
    ],
    [
      "aliases join transitively: OSV PYSEC to GHSA to CVE",
      () => [
        aDraft("osv").withAliases("PYSEC-2023-1", "GHSA-2222-3333-4444").build(),
        aDraft("github").withAliases("GHSA-2222-3333-4444", "CVE-2023-0001").build(),
        aDraft("nvd").withAliases("CVE-2023-0001").build(),
      ],
      [["CVE-2023-0001", "GHSA-2222-3333-4444", "PYSEC-2023-1"]],
    ],
    [
      "records with no shared Alias stay separate",
      () => [
        aDraft("nvd").withAliases("CVE-2024-0001").build(),
        aDraft("github").withAliases("GHSA-2222-3333-4444").build(),
      ],
      [["CVE-2024-0001"], ["GHSA-2222-3333-4444"]],
    ],
    [
      "a GHSA with no CVE is displayed under its GHSA",
      () => [aDraft("github").withAliases("GHSA-2222-3333-4444", "PKSA-abcd-efgh-ijkl").build()],
      [["GHSA-2222-3333-4444", "PKSA-abcd-efgh-ijkl"]],
    ],
  ])("%s", (_name, drafts, expected) => {
    const result = mergeAdvisoryDrafts(drafts());
    expect(result.conflicts).toEqual([]);
    expect(result.advisories.map((a) => a.aliases.map((x) => x.id))).toEqual(expected);
    expect(result.advisories.map((a) => a.displayId)).toEqual(expected.map((e) => e[0] as string));
  });

  test("the order of the drafts never changes the result", () => {
    const drafts = [
      aDraft("osv").withAliases("PYSEC-2023-1", "GHSA-2222-3333-4444").titled("OSV").build(),
      aDraft("github").withAliases("GHSA-2222-3333-4444", "CVE-2023-0001").titled("GH").build(),
      aDraft("nvd").withAliases("CVE-2023-0001").scored("3.1", 7.5).build(),
      aDraft("nvd").withAliases("CVE-2023-0002").build(),
    ];
    const forwards = mergeAdvisoryDrafts(drafts);
    expect(mergeAdvisoryDrafts([...drafts].reverse())).toEqual(forwards);
    expect(
      mergeAdvisoryDrafts([drafts[2], drafts[0], drafts[3], drafts[1]] as SourcedAdvisoryDraft[]),
    ).toEqual(forwards);
  });

  test("merging the same drafts twice gives the same Advisories", () => {
    const drafts = [
      aDraft("cve-record").withAliases("CVE-2024-4577").described("A bug. More.").build(),
      aDraft("kev").withAliases("CVE-2024-4577").exploited("2024-06-12T00:00:00Z").build(),
    ];
    expect(mergeAdvisoryDrafts(drafts)).toEqual(mergeAdvisoryDrafts(drafts));
  });

  test("keeps every contributing Source and record for attribution (ADR-0014)", () => {
    const advisory = only([
      aDraft("nvd").withAliases("CVE-2024-4577").withRecordId(30).build(),
      aDraft("cve-record").withAliases("CVE-2024-4577").withRecordId(10).build(),
      aDraft("kev").withAliases("CVE-2024-4577").withRecordId(20).build(),
    ]);
    expect(advisory.sourceRecordIds).toEqual([10, 20, 30]);
    expect(advisory.sourceIds).toEqual(["cisa-kev", "cve-list", "nvd"]);
  });
});

describe("two different CVE IDs are never merged (ADR-0007)", () => {
  test("a GHSA naming two CVEs is held back and flagged; the CVEs stay apart", () => {
    const ghsa = aDraft("github")
      .withAliases("GHSA-2222-3333-4444", "CVE-2024-0001", "CVE-2024-0002")
      .withRecordId(3)
      .build();
    const result = mergeAdvisoryDrafts([
      aDraft("nvd").withAliases("CVE-2024-0001").withRecordId(1).build(),
      aDraft("nvd").withAliases("CVE-2024-0002").withRecordId(2).build(),
      ghsa,
    ]);
    expect(result.advisories.map((a) => [a.displayId, a.sourceRecordIds])).toEqual([
      ["CVE-2024-0001", [1]],
      ["CVE-2024-0002", [2]],
    ]);
    expect(result.conflicts).toEqual([
      {
        key: "CVE-2024-0001 CVE-2024-0002",
        cveIds: ["CVE-2024-0001", "CVE-2024-0002"],
        sharedAliases: [],
        sourceRecordIds: [1, 2, 3],
        heldBackSourceRecordIds: [3],
      },
    ]);
  });

  test("two records joined through a shared GHSA: each keeps its CVE, the GHSA goes to neither", () => {
    const result = mergeAdvisoryDrafts([
      aDraft("osv")
        .withAliases("OSV-1", "GHSA-2222-3333-4444", "CVE-2024-0001")
        .withRecordId(1)
        .build(),
      aDraft("osv")
        .withAliases("OSV-2", "GHSA-2222-3333-4444", "CVE-2024-0002")
        .withRecordId(2)
        .build(),
    ]);
    expect(result.advisories.map((a) => a.aliases.map((x) => x.id))).toEqual([
      ["CVE-2024-0001", "OSV-1"],
      ["CVE-2024-0002", "OSV-2"],
    ]);
    expect(result.conflicts[0]?.sharedAliases).toEqual(["GHSA-2222-3333-4444"]);
    expect(result.conflicts[0]?.heldBackSourceRecordIds).toEqual([]);
  });

  test("a record with no CVE joins the one CVE group it touches, or is held back", () => {
    const result = mergeAdvisoryDrafts([
      aDraft("nvd").withAliases("CVE-2024-0001", "OSV-1").withRecordId(1).build(),
      aDraft("nvd").withAliases("CVE-2024-0002", "OSV-2").withRecordId(2).build(),
      // Bridges the two CVEs: held back.
      aDraft("github").withAliases("GHSA-2222-3333-4444", "OSV-1", "OSV-2").withRecordId(3).build(),
      // Touches only CVE-2024-0001's group: joins it.
      aDraft("wordfence").withAliases("WF-1", "OSV-1").withRecordId(4).build(),
    ]);
    expect(result.advisories.map((a) => [a.displayId, a.sourceRecordIds])).toEqual([
      ["CVE-2024-0001", [1, 4]],
      ["CVE-2024-0002", [2]],
    ]);
    expect(result.conflicts[0]?.heldBackSourceRecordIds).toEqual([3]);
  });
});

describe("choosing severity (ADR-0007)", () => {
  test.each<[string, () => SourcedAdvisoryDraft[], number | null, CvssVersion | null, Severity]>([
    [
      "the CVE record's score beats NVD's and GitHub's",
      () => [
        aDraft("github").withAliases("CVE-1999-0001").scored("3.1", 5).build(),
        aDraft("nvd").withAliases("CVE-1999-0001").scored("3.1", 7.5).build(),
        aDraft("cve-record").withAliases("CVE-1999-0001").scored("3.1", 9.8).build(),
      ],
      9.8,
      "3.1",
      "critical",
    ],
    [
      "without a CVE record score, NVD's",
      () => [
        aDraft("github").withAliases("CVE-1999-0001").scored("3.1", 5).build(),
        aDraft("nvd").withAliases("CVE-1999-0001").scored("3.1", 7.5).build(),
      ],
      7.5,
      "3.1",
      "high",
    ],
    [
      "then GitHub's, then Wordfence's",
      () => [
        aDraft("wordfence").withAliases("CVE-1999-0001").scored("3.1", 6.1).build(),
        aDraft("github").withAliases("CVE-1999-0001").scored("3.1", 5.3).build(),
      ],
      5.3,
      "3.1",
      "medium",
    ],
    [
      "CVSS 4.0 beats 3.1 from the same Source",
      () => [
        aDraft("cve-record")
          .withAliases("CVE-1999-0001")
          .scored("3.1", 9.8)
          .scored("4.0", 9.3)
          .build(),
      ],
      9.3,
      "4.0",
      "critical",
    ],
    [
      "but a CVSS 4.0 from a lower Source never beats the CVE record's 3.1",
      () => [
        aDraft("cve-record").withAliases("CVE-1999-0001").scored("3.1", 3.1).build(),
        aDraft("github").withAliases("CVE-1999-0001").scored("4.0", 8.7).build(),
      ],
      3.1,
      "3.1",
      "low",
    ],
    [
      "a CNA score relayed by NVD counts as the CVE record's",
      () => [
        aDraft("nvd")
          .withAliases("CVE-1999-0001")
          .scored("3.1", 7.5)
          .scored("3.1", 9.1, { fromCveRecord: true })
          .build(),
      ],
      9.1,
      "3.1",
      "critical",
    ],
    [
      "missing everywhere: unscored",
      () => [
        aDraft("cve-record").withAliases("CVE-1999-0001").build(),
        aDraft("kev").withAliases("CVE-1999-0001").build(),
      ],
      null,
      null,
      "unscored",
    ],
    [
      "a score of exactly 0 is low, not missing",
      () => [aDraft("nvd").withAliases("CVE-1999-0001").scored("3.1", 0).build()],
      0,
      "3.1",
      "low",
    ],
  ])("%s", (_name, drafts, score, version, severity) => {
    const advisory = only(drafts());
    expect([advisory.cvssScore, advisory.cvssVersion, advisory.severity]).toEqual([
      score,
      version,
      severity,
    ]);
  });

  test("CISA KEV can never set the score", () => {
    expect(chooseScore([aDraft("kev").scored("3.1", 10).build()])).toBeNull();
  });
});

describe("choosing the title (ADR-0007)", () => {
  test.each<[string, () => SourcedAdvisoryDraft[], string]>([
    [
      "GitHub's summary first",
      () => [
        aDraft("wordfence").withAliases("CVE-1999-0001").titled("Wordfence title").build(),
        aDraft("github").withAliases("CVE-1999-0001").titled("GitHub summary").build(),
        aDraft("cve-record")
          .withAliases("CVE-1999-0001")
          .titled("CNA title")
          .described("Desc.")
          .build(),
      ],
      "GitHub summary",
    ],
    [
      "then Wordfence's title",
      () => [
        aDraft("wordfence").withAliases("CVE-1999-0001").titled("Elementor <= 3.0 - XSS").build(),
        aDraft("nvd").withAliases("CVE-1999-0001").described("Long text. More.").build(),
      ],
      "Elementor <= 3.0 - XSS",
    ],
    [
      "then the first sentence of the description",
      () => [
        aDraft("nvd")
          .withAliases("CVE-2024-4577")
          .described(
            "In PHP versions 8.1.* before 8.1.29, 8.2.* before 8.2.20 and 8.3.* before 8.3.8, when using Apache and PHP-CGI on Windows, the system may interpret characters. This may allow injection.",
          )
          .build(),
      ],
      "In PHP versions 8.1.* before 8.1.29, 8.2.* before 8.2.20 and 8.3.* before 8.3.8, when using Apache and PHP-CGI on Windows, the system may interpret characters.",
    ],
    [
      "with no description, another Source's title",
      () => [aDraft("osv").withAliases("PYSEC-2024-1").titled("  OSV\n summary ").build()],
      "OSV summary",
    ],
    [
      "with nothing at all, the display ID",
      () => [aDraft("kev").withAliases("CVE-1999-0001").build()],
      "CVE-1999-0001",
    ],
  ])("%s", (_name, drafts, title) => {
    expect(only(drafts()).title).toBe(title);
  });

  test("the description comes from the CVE record first, and CISA KEV last", () => {
    const advisory = only([
      aDraft("kev").withAliases("CVE-1999-0001").described("KEV text.").build(),
      aDraft("github").withAliases("CVE-1999-0001").described("GitHub text.").build(),
      aDraft("cve-record").withAliases("CVE-1999-0001").described("  CNA text.  ").build(),
    ]);
    expect(advisory.description).toBe("CNA text.");
    expect(
      only([aDraft("kev").withAliases("CVE-1999-0001").described("KEV text.").build()]).description,
    ).toBe("KEV text.");
  });
});

describe("Exploited, only from CISA KEV (ADR-0007)", () => {
  const advisory = aDraft("nvd").withAliases("CVE-2024-4577").published("2024-06-09T20:15:00Z");
  const kev = aDraft("kev").withAliases("CVE-2024-4577").exploited("2024-06-12T00:00:00Z");

  test.each<[string, () => SourcedAdvisoryDraft[], string | null]>([
    [
      "KEV arriving after the Advisory",
      () => [advisory.withRecordId(1).build(), kev.withRecordId(2).build()],
      "2024-06-12T00:00:00.000Z",
    ],
    [
      "KEV arriving before the Advisory",
      () => [kev.withRecordId(1).build(), advisory.withRecordId(2).build()],
      "2024-06-12T00:00:00.000Z",
    ],
    ["no KEV record", () => [advisory.build()], null],
    [
      "another Source claiming exploitation is ignored",
      () => [aDraft("osv").withAliases("CVE-2024-4577").exploited("2020-01-01T00:00:00Z").build()],
      null,
    ],
  ])("%s", (_name, drafts, exploitedAt) => {
    expect(only(drafts()).exploitedAt?.toISOString() ?? null).toBe(exploitedAt);
  });

  test("a KEV record alone is an Advisory, exploited, with no published date", () => {
    const result = only([kev.build()]);
    expect(result.exploitedAt?.toISOString()).toBe("2024-06-12T00:00:00.000Z");
    expect(result.publishedAt).toBeNull();
  });

  test("a KEV record with no date counts from when it was fetched", () => {
    const result = only([
      aDraft("kev").withAliases("CVE-1999-0001").fetchedAt("2026-12-10T00:00:00Z").build(),
    ]);
    expect(result.exploitedAt?.toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });
});

describe("dates, affected Products and references", () => {
  test("published is the earliest, modified the latest, first seen the earliest fetch", () => {
    const advisory = only([
      aDraft("nvd")
        .withAliases("CVE-1999-0001")
        .published("2024-01-02T00:00:00Z")
        .modified("2024-03-01T00:00:00Z")
        .fetchedAt("2026-12-02T00:00:00Z")
        .build(),
      aDraft("cve-record")
        .withAliases("CVE-1999-0001")
        .published("2024-01-01T00:00:00Z")
        .modified("2024-02-01T00:00:00Z")
        .fetchedAt("2026-12-01T00:00:00Z")
        .build(),
    ]);
    expect(advisory.publishedAt?.toISOString()).toBe("2024-01-01T00:00:00.000Z");
    expect(advisory.modifiedAt?.toISOString()).toBe("2024-03-01T00:00:00.000Z");
    expect(advisory.firstSeenAt.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  test("keeps every affected Product with its versions exactly as published (ADR-0011)", () => {
    const ranges = [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed: "8.4.2" }] }];
    const advisory = only([
      aDraft("osv")
        .withAliases("CVE-1999-0001")
        .affecting(pkg("Packagist", "laravel/framework"), ranges)
        .build(),
      aDraft("nvd")
        .withAliases("CVE-1999-0001")
        .affecting(
          { kind: "cpe", cpe: "cpe:2.3:a:laravel:laravel:*:*:*:*:*:*:*:*" },
          { versionEndExcluding: "8.4.2" },
        )
        .affecting(
          { kind: "cpe", cpe: "cpe:2.3:a:laravel:laravel:*:*:*:*:*:*:*:*" },
          { versionEndExcluding: "8.4.2" },
        )
        .withReferences("https://example.com/a", "https://example.com/a")
        .build(),
      aDraft("cve-record")
        .withAliases("CVE-1999-0001")
        .affecting(cveName("Laravel", "Framework"))
        .build(),
    ]);
    expect(advisory.affected).toEqual([
      { sourceId: "osv", identifier: pkg("Packagist", "laravel/framework"), versions: ranges },
      {
        sourceId: "nvd",
        identifier: cpe("cpe:2.3:a:laravel:laravel:*:*:*:*:*:*:*:*"),
        versions: { versionEndExcluding: "8.4.2" },
      },
      { sourceId: "cve-list", identifier: cveName("Laravel", "Framework"), versions: null },
    ] as typeof advisory.affected);
    expect(advisory.references).toEqual([{ url: "https://example.com/a", type: "other" }]);
  });

  test("a reference in several Sources is listed once, with the strongest type any gives it", () => {
    const merged = only([
      aDraft("cve-record")
        .withAliases("CVE-1999-0001")
        .withReferences({ url: "https://a.test/fix", type: "advisory" }, "https://a.test/poc")
        .build(),
      aDraft("osv")
        .withAliases("CVE-1999-0001")
        .withReferences(
          "https://a.test/fix",
          { url: "https://a.test/fix", type: "patch" },
          { url: "https://a.test/poc", type: "exploit" },
        )
        .build(),
    ]);
    expect(merged.references).toEqual([
      { url: "https://a.test/fix", type: "patch" },
      { url: "https://a.test/poc", type: "exploit" },
    ]);
  });
});

describe("text helpers", () => {
  test.each([
    ["One. Two.", "One."],
    ["Version 1.2.3 is bad. Upgrade.", "Version 1.2.3 is bad."],
    ["No full stop at all", "No full stop at all"],
    ["Ends here.", "Ends here."],
    ["Is it bad? Yes.", "Is it bad?"],
    ["Uses e.g. lower case. Then", "Uses e.g. lower case."],
  ])("firstSentence(%p) is %p", (input, expected) => {
    expect(firstSentence(input)).toBe(expected);
  });

  test("a very long first sentence is shortened", () => {
    const title = firstSentence(`${"a".repeat(500)}.`);
    expect(title).toHaveLength(300);
    expect(title.endsWith("…")).toBe(true);
  });

  test("cleanText removes control characters and collapses spaces", () => {
    expect(cleanText(" a\u0000b\u001b[31m\n\t c ")).toBe("a b [31m c");
  });
});

describe("review fixes", () => {
  test("a no-CVE record joins a CVE group through another no-CVE record", () => {
    const result = mergeAdvisoryDrafts([
      aDraft("nvd").withAliases("CVE-2024-0001", "GHSA-2222-3333-4444").withRecordId(1).build(),
      aDraft("osv").withAliases("GHSA-2222-3333-4444", "PYSEC-2024-1").withRecordId(2).build(),
      aDraft("osv").withAliases("PYSEC-2024-1").withRecordId(3).build(),
      aDraft("nvd").withAliases("CVE-2024-0002", "OSV-9").withRecordId(4).build(),
      // Joins the two CVEs, so the component conflicts.
      aDraft("other")
        .withAliases("CVE-2024-0002", "PYSEC-2024-1", "CVE-2024-0001")
        .withRecordId(5)
        .build(),
    ]);
    expect(result.advisories.map((a) => [a.displayId, a.sourceRecordIds])).toEqual([
      ["CVE-2024-0001", [1, 2, 3]],
      ["CVE-2024-0002", [4]],
    ]);
    expect(result.conflicts[0]?.heldBackSourceRecordIds).toEqual([5]);
  });

  test("a long title is never cut inside an emoji", () => {
    const title = `${"a".repeat(298)}😀😀 tail`;
    const merged = only([aDraft("github").withAliases("CVE-1999-0001").titled(title).build()]);
    expect(merged.title.isWellFormed()).toBe(true);
    expect(merged.title).toBe(`${"a".repeat(298)}😀…`);
  });

  test("only the CVE record's references (from the CVE List or NVD) are kept for slug matching", () => {
    const merged = only([
      aDraft("cve-record")
        .withAliases("CVE-1999-0001")
        .withReferences("https://a.test/cna")
        .build(),
      aDraft("nvd").withAliases("CVE-1999-0001").withReferences("https://a.test/nvd").build(),
      aDraft("osv")
        .withAliases("CVE-1999-0001")
        .withReferences("https://wordpress.org/plugins/elementor/")
        .build(),
    ]);
    expect(merged.cveRecordReferences).toEqual(["https://a.test/cna", "https://a.test/nvd"]);
    expect(merged.references).toHaveLength(3);
  });
});

describe("Exploited only while in the latest KEV catalog", () => {
  const drafts = () => [
    aDraft("nvd").withAliases("CVE-2024-4577").withRecordId(1).build(),
    aDraft("kev")
      .withAliases("CVE-2024-4577")
      .exploited("2024-06-12T00:00:00Z")
      .withRecordId(2)
      .build(),
  ];
  test.each([
    ["no list given: any KEV record counts", undefined, "2024-06-12T00:00:00.000Z"],
    ["in the latest catalog", new Set(["CVE-2024-4577"]), "2024-06-12T00:00:00.000Z"],
    ["removed from the latest catalog", new Set(["CVE-2023-0001"]), null],
    ["no catalog list stored", new Set<string>(), null],
  ] as const)("%s", (_name, exploitedCveIds, expected) => {
    const options = exploitedCveIds === undefined ? {} : { exploitedCveIds };
    const [advisory] = mergeAdvisoryDrafts(drafts(), options).advisories;
    expect(advisory?.exploitedAt?.toISOString() ?? null).toBe(expected);
  });
});

describe("weaknesses, vector, SSVC and ransomware use (ADR-0044)", () => {
  const cve = "CVE-2024-4577";

  test("keeps every CWE once, with the Sources that gave it and CISA's credit, sorted by number", () => {
    const result = only([
      aDraft("nvd").withAliases(cve).withWeaknesses("CWE-89", "CWE-100").build(),
      aDraft("github").withAliases(cve).withWeaknesses("CWE-89").build(),
      aDraft("cve-record")
        .withAliases(cve)
        .withWeaknesses({ cweId: "CWE-79", fromCisaAdp: true })
        .build(),
    ]);
    expect(result.weaknesses).toEqual([
      { cweId: "CWE-79", sources: ["cve-list"], fromCisaAdp: true },
      { cweId: "CWE-89", sources: ["github-advisories", "nvd"], fromCisaAdp: false },
      { cweId: "CWE-100", sources: ["nvd"], fromCisaAdp: false },
    ]);
  });

  test("the vector is the chosen score's", () => {
    const result = only([
      aDraft("osv").withAliases(cve).scored("3.1", 5, { vector: "CVSS:3.1/AV:L" }).build(),
      aDraft("nvd").withAliases(cve).scored("3.1", 9.8, { vector: "CVSS:3.1/AV:N" }).build(),
    ]);
    expect(result.cvssScore).toBe(9.8);
    expect(result.cvssVector).toBe("CVSS:3.1/AV:N");
    expect(only([aDraft("nvd").withAliases(cve).build()]).cvssVector).toBeNull();
  });

  test("SSVC comes only from the CVE record and never marks it Exploited", () => {
    const fromCve = only([
      aDraft("cve-record").withAliases(cve).withSsvc({ exploitation: "active" }).build(),
    ]);
    expect(fromCve.ssvc?.exploitation).toBe("active");
    expect(fromCve.exploitedAt).toBeNull();
    const fromOther = only([
      aDraft("osv").withAliases(cve).withSsvc({ exploitation: "active" }).build(),
    ]);
    expect(fromOther.ssvc).toBeNull();
  });

  test("ransomware use comes only from a KEV record that still counts", () => {
    const kev = () => aDraft("kev").withAliases(cve).exploited("2024-06-12T00:00:00Z");
    expect(only([kev().ransomwareUse(true).build()]).knownRansomwareUse).toBe(true);
    expect(only([kev().ransomwareUse(false).build()]).knownRansomwareUse).toBe(false);
    expect(only([kev().build()]).knownRansomwareUse).toBeNull();
    const dropped = mergeAdvisoryDrafts([kev().ransomwareUse(true).build()], {
      exploitedCveIds: new Set(),
    }).advisories[0];
    expect(dropped?.knownRansomwareUse).toBeNull();
    const osv = aDraft("osv").withAliases(cve).ransomwareUse(true).build();
    expect(only([osv]).knownRansomwareUse).toBeNull();
  });

  test("has an Exploit reference when any merged reference is typed Exploit", () => {
    const url = "https://example.com/poc";
    expect(
      only([aDraft("nvd").withAliases(cve).withReferences({ url, type: "exploit" }).build()])
        .hasExploitReference,
    ).toBe(true);
    expect(
      only([aDraft("nvd").withAliases(cve).withReferences(url).build()]).hasExploitReference,
    ).toBe(false);
    // The page shows only http(s) links, so no other scheme may set the flag.
    const script = { url: "javascript:alert(1)", type: "exploit" as const };
    expect(
      only([aDraft("nvd").withAliases(cve).withReferences(script).build()]).hasExploitReference,
    ).toBe(false);
  });
});
