import { describe, expect, test } from "bun:test";
import { mergeReferences, referenceTypeFromTags } from "./advisory-reference.ts";

describe("referenceTypeFromTags", () => {
  test.each([
    [["vendor-advisory", "patch"], "patch"], // CVE JSON 5
    [["Vendor Advisory"], "advisory"], // NVD
    [["Third Party Advisory", "Exploit"], "exploit"],
    [["FIX"], "patch"], // OSV
    [["EVIDENCE"], "exploit"],
    [["ADVISORY"], "advisory"],
    [["WEB"], "other"],
    [["x_refsource_CONFIRM"], "other"],
    [["constructor"], "other"],
    [[], "other"],
  ] as const)("%p is %s", (tags, type) => {
    expect(referenceTypeFromTags(tags)).toBe(type);
  });
});

test("mergeReferences keeps each URL once, in first-seen order, with its strongest type", () => {
  expect(
    mergeReferences(
      [
        { url: "https://a.test/1", type: "other" },
        { url: "https://a.test/2", type: "exploit" },
      ],
      [
        { url: "https://a.test/2", type: "patch" },
        { url: "https://a.test/1", type: "advisory" },
      ],
    ),
  ).toEqual([
    { url: "https://a.test/1", type: "advisory" },
    { url: "https://a.test/2", type: "exploit" },
  ]);
});
