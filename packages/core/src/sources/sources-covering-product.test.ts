import { describe, expect, test } from "bun:test";
import { feedSourceId } from "./adapters/product-feeds/product-feed-source.ts";
import { sourcesCoveringProduct } from "./sources-covering-product.ts";

const FEED = "https://www.php.net/feed.atom";
const sources = [
  { id: "nvd", matchesOn: ["cpe", "keyword"] as const },
  { id: "osv", matchesOn: ["package"] as const },
  { id: "cisa-kev" },
  { id: feedSourceId(FEED) },
  { id: feedSourceId("https://example.com/other.xml") },
];
const ids = (covering: ReturnType<typeof sourcesCoveringProduct>) =>
  covering.map((c) => [c.source.id, c.matchesOn]);

describe("sourcesCoveringProduct", () => {
  test("an Identifier Source covers through each Identifier of a kind it matches on; a feed covers its own Product", () => {
    const covering = sourcesCoveringProduct(
      {
        identifiers: [
          { kind: "cpe", label: "cpe a" },
          { kind: "cpe", label: "cpe b" },
          { kind: "keyword", label: 'keyword "php"' },
        ],
        feeds: [FEED],
      },
      sources,
    );
    // The keyword is ignored: the Product has another Identifier (ADR-0005).
    expect(ids(covering)).toEqual([
      ["nvd", ["cpe a", "cpe b"]],
      [feedSourceId(FEED), [FEED]],
    ]);
  });

  test("a keyword counts only when the Product has nothing else", () => {
    const covering = sourcesCoveringProduct(
      { identifiers: [{ kind: "keyword", label: 'keyword "x"' }], feeds: [] },
      sources,
    );
    expect(ids(covering)).toEqual([["nvd", ['keyword "x"']]]);
  });

  test("a vendor's own Source covers only Products with a CPE of that vendor", () => {
    const msrc = {
      id: "msrc",
      matchesOn: ["cpe", "package"] as const,
      coverageCpeVendors: ["microsoft"],
    };
    const product = (cpe: string) => ({
      identifiers: [
        { kind: "cpe", label: `cpe ${cpe}` },
        { kind: "package", label: "package npm/x" },
      ],
      feeds: [],
    });
    expect(ids(sourcesCoveringProduct(product("cpe:2.3:o:microsoft:windows_11"), [msrc]))).toEqual([
      ["msrc", ["cpe cpe:2.3:o:microsoft:windows_11"]],
    ]);
    expect(sourcesCoveringProduct(product("cpe:2.3:a:php:php"), [msrc])).toEqual([]);
  });

  test("an endoflife-date name finds no Advisories, so keywords still count (ADR-0045)", () => {
    const covering = sourcesCoveringProduct(
      {
        identifiers: [
          { kind: "keyword", label: 'keyword "x"' },
          { kind: "endoflife-date", label: "endoflife-date x" },
        ],
        feeds: [],
      },
      [...sources, { id: "endoflife-date", matchesOn: ["endoflife-date"] as const }],
    );
    expect(ids(covering)).toEqual([
      ["nvd", ['keyword "x"']],
      ["endoflife-date", ["endoflife-date x"]],
    ]);
  });

  test("a Product with no Identifiers or feeds has no covering Source", () => {
    expect(sourcesCoveringProduct({ identifiers: [], feeds: [] }, sources)).toEqual([]);
  });
});
