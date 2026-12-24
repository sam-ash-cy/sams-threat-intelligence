import { expect, test } from "bun:test";
import { checkAdvisoryDraft, fitAdvisoryDraftToLimits } from "../../../merge/advisory-draft.ts";
import december from "./fixtures/2026-Dec.json" with { type: "json" };
import { msrcAdvisoryDraftReader as reader } from "./msrc-advisory-draft-reader.ts";
import { readMsrcDocument } from "./msrc-source.ts";

const records = readMsrcDocument("2026-Dec", december) ?? [];
const draftOf = (index: number) => {
  const draft = reader.read({
    sourceId: reader.sourceId,
    externalId: "x",
    payload: records[index],
    modifiedAt: null,
  });
  if (draft === null) throw new Error("no draft");
  return checkAdvisoryDraft(fitAdvisoryDraftToLimits(draft), reader.sourceId);
};

test("reads a Microsoft CVE: title, plain-text description, score, CWE, CPE and links", () => {
  const draft = draftOf(0);
  expect(reader.origin).toBe("other");
  expect(draft.aliases).toEqual(["CVE-2026-105019"]);
  expect(draft.title).toBe("Microsoft Windows Codecs Library Information Disclosure Vulnerability");
  expect(draft.description).toStartWith(
    "Untrusted pointer dereference in Microsoft Windows Codecs",
  );
  expect(draft.description).not.toContain("<p>");
  expect(draft.scores).toEqual([
    {
      version: "3.1",
      score: expect.any(Number),
      vector: "CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:U/C:H/I:N/A:N/E:U/RL:O/RC:C",
    },
  ]);
  expect(draft.weaknesses).toEqual([{ cweId: "CWE-822" }]);
  expect(draft.affected).toEqual([
    {
      identifier: { kind: "cpe", cpe: "cpe:2.3:a:microsoft:office:*:*:android:*:*:*:*:*" },
      versions: "Microsoft Office for Android",
    },
  ]);
  expect(draft.references).toEqual([
    {
      url: "https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-105019",
      type: "advisory",
    },
    { url: "https://support.microsoft.com/en-us/microsoft-365", type: "patch" },
  ]);
  expect(draft.publishedAt?.toISOString()).toBe("2026-12-08T08:00:00.000Z");
});

test("takes published and modified from the revision history, and skips empty links", () => {
  const draft = draftOf(1);
  expect(draft.publishedAt?.toISOString()).toBe("2026-12-08T08:00:00.000Z");
  expect(draft.modifiedAt?.toISOString()).toBe("2026-12-11T08:00:00.000Z");
  expect(draft.references.map((r) => r.url)).toEqual([
    "https://msrc.microsoft.com/update-guide/vulnerability/CVE-2026-122187",
    "https://github.com/microsoft/msquic/security/advisories/GHSA-w5f4-fx9m-m4q7",
  ]);
});

test("reads the vendor fix with its build and product names, and not MSRC's release notes", () => {
  expect(draftOf(0).remediations).toEqual([
    {
      kind: "vendor-fix",
      details: "Release Notes. Fixed build 16.0.20625.20014",
      url: "https://support.microsoft.com/en-us/microsoft-365",
      products: ["Microsoft Office for Android"],
    },
  ]);
  // An empty URL is no link.
  expect(draftOf(1).remediations?.[0]?.url).toBeNull();
});

test("reads a workaround's HTML as plain text, and lists a repeated fix once", () => {
  const fix = {
    Type: 2,
    URL: "https://support.microsoft.com/kb",
    Description: { Value: "5048661" },
  };
  const draft = reader.read({
    sourceId: reader.sourceId,
    externalId: "x",
    payload: {
      documentId: "2026-Dec",
      vulnerability: {
        CVE: "CVE-2026-0001",
        Remediations: [
          {
            Type: 0,
            Description: { Value: "<p>Disable the <strong>WebDAV</strong> service.</p>" },
          },
          { ...fix, ProductID: ["1"] },
          { ...fix, ProductID: ["2"] },
        ],
      },
      products: [
        { productId: "1", name: "Windows 10" },
        { productId: "2", name: "Windows 11" },
      ],
    },
    modifiedAt: null,
  });
  expect(draft?.remediations).toEqual([
    { kind: "workaround", details: "Disable the WebDAV service.", url: null, products: [] },
    {
      kind: "vendor-fix",
      details: "KB5048661",
      url: "https://support.microsoft.com/kb",
      products: ["Windows 10", "Windows 11"],
    },
  ]);
});

test("refuses a payload of the wrong shape", () => {
  expect(() =>
    reader.read({
      sourceId: reader.sourceId,
      externalId: "x",
      payload: { CVE: 1 },
      modifiedAt: null,
    }),
  ).toThrow();
});
