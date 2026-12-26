import { afterAll, expect, test } from "bun:test";
import { aCatalog, aProduct, keyword, pkg } from "@sti/testing";
import { loadCatalog } from "../catalog/load-catalog-into-db.ts";
import { createTestDb } from "../test-database.ts";
import { readCatalogMatchIndex } from "./read-catalog-match-index.ts";

const handle = await createTestDb();
afterAll(() => handle.close());

test("the last index is reused until an Identifier is added, removed or replaced", async () => {
  const { db } = handle;
  const lodash = pkg("npm", "lodash");
  let last = await readCatalogMatchIndex(db, null);
  for (const identifiers of [
    [lodash, keyword("lodash")],
    [lodash],
    [lodash, keyword("lo-dash")],
    [lodash, keyword("low-dash")],
  ]) {
    const product = aProduct()
      .named("Lodash")
      .withIdentifier(...identifiers);
    await loadCatalog(db, aCatalog().withProduct(product).build());
    const next = await readCatalogMatchIndex(db, last);
    expect(next).not.toBe(last);
    expect(await readCatalogMatchIndex(db, next)).toBe(next);
    last = next;
  }
});
