import { expect, test } from "bun:test";
import { describeCategoryCard, describeCategoryFill } from "./describe-category-fill.ts";

test("a card says what its kind holds", () => {
  expect(describeCategoryCard("products", 1)).toBe("1 Product");
  expect(describeCategoryCard("products", 3)).toBe("3 Products");
  expect(describeCategoryCard("directory", 0)).toBe("Directory");
});

test("a filter Category's fill gives its rule and count", () => {
  const filtered = (filterRule: string | null, advisoryCount: number | null) =>
    describeCategoryFill({
      kind: "advisory-filter",
      filterRule,
      advisoryCount,
    } as Parameters<typeof describeCategoryFill>[0]);
  expect(filtered("CWE-79", 1)).toBe("1 Advisory from every Source with CWE-79.");
  expect(filtered(null, null)).toBe(
    "Advisories that pass a saved filter. This Category has no filter yet.",
  );
});

test("a feed Category's fill names its feeds' publishers (ADR-0042)", () => {
  const feed = (url: string, publisher: string) => ({
    url,
    publisher,
    publisherKind: "official" as const,
  });
  const fed = (feeds: ReturnType<typeof feed>[]) =>
    describeCategoryFill({ kind: "feed", feeds } as Parameters<typeof describeCategoryFill>[0]);
  expect(
    fed([
      feed("https://www.cisa.gov/news.xml", "CISA"),
      feed("https://www.cisa.gov/cybersecurity-advisories/alerts.xml", "CISA"),
      feed("https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml", "NCSC"),
    ]),
  ).toBe("Bulletins from 3 feeds: CISA, NCSC.");
  expect(fed([])).toBe("Bulletins from its own news feeds. It has none yet.");
});
