import { expect, test } from "bun:test";
import { topLevelCategories } from "./top-level-categories.ts";

const item = (slug: string, section: boolean, parents: string[] = []) => ({
  slug,
  name: slug,
  productCount: 0,
  kind: "products" as const,
  parents: parents.map((p) => ({ slug: p, position: 0 })),
  icon: null,
  featured: false,
  section,
  totalProductCount: 0,
  advisoryCount: null,
  linkCount: 0,
  feedItemCount: 0,
  description: null,
});

test("the top level is the sections, or parentless Categories until there are sections", () => {
  expect(topLevelCategories([item("cms", false), item("php", false)]).map((c) => c.slug)).toEqual([
    "cms",
    "php",
  ]);
  expect(
    topLevelCategories([
      item("cms", false),
      item("software", true),
      item("web", false, ["software"]),
    ]).map((c) => c.slug),
  ).toEqual(["software"]);
});
