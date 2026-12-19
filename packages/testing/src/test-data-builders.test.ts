import { expect, test } from "bun:test";
import { aCatalog, aCategory, aProduct, cpe, keyword } from "./test-data-builders.ts";

test("builders give valid, unique defaults", () => {
  const a = aProduct().build();
  const b = aProduct().build();
  expect(a.name).not.toBe(b.name);
  expect(a.slug).toMatch(/^product-\d+$/);
});

test("a Catalog adds the Categories its Products reference", () => {
  const cms = aCategory().named("CMS").build();
  const catalog = aCatalog()
    .withProduct(aProduct().named("WordPress").inCategories(cms, "blogs"))
    .build();
  expect(catalog.categories.map((c) => c.slug)).toEqual(["cms", "blogs"]);
});

test("toFile writes keywords in file form", () => {
  const file = aCatalog()
    .withProduct(aProduct().named("X").withIdentifier(keyword("x"), cpe("cpe:2.3:a:x:x")))
    .toFile();
  expect(file["products"]).toEqual([
    expect.objectContaining({ identifiers: [{ keywords: ["x"] }, { cpe: "cpe:2.3:a:x:x" }] }),
  ]);
});
