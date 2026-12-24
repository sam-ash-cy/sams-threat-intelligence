import { afterAll, expect, test } from "bun:test";
import {
  ENDOFLIFE_DATE_URL,
  endoflifeDateSource,
  type Logger,
  parseCatalog,
  type SyncClock,
} from "@sti/core";
import { loadCatalog, readProductPage } from "@sti/db";
import { createTestDb } from "@sti/db/testing";
import { captureLogMessages, createFakeFetch, fakeResolveHostAddresses } from "@sti/testing";
import { createSyncRunner } from "./create-sync-runner.ts";

/** endoflife.date through the real runner and database (ADR-0045). */

const handle = await createTestDb();
const db = handle.db;
afterAll(() => handle.close());

const clock: SyncClock = { now: () => new Date("2026-12-24T12:00:00Z"), sleep: async () => {} };
const recorded = await Bun.file(
  new URL(
    "../../core/src/sources/adapters/endoflife-date/fixtures/products-full.json",
    import.meta.url,
  ),
).text();

function sync(response: Response, log?: Logger) {
  const { fetch } = createFakeFetch({ [ENDOFLIFE_DATE_URL]: response });
  return createSyncRunner({
    db,
    fetch,
    resolveHostAddresses: fakeResolveHostAddresses(),
    clock,
    keys: new Map(),
    ...(log && { log }),
  }).runSource(endoflifeDateSource);
}

const load = (identifiers: object[]) =>
  loadCatalog(
    db,
    parseCatalog({
      categories: [{ name: "Languages" }],
      products: [{ name: "PHP", categories: ["Languages"], identifiers }],
    }),
  );
const page = () => readProductPage(db, "php");
const cpe = { cpe: "cpe:2.3:a:php:php" };

test("builds lifecycles for Products with the Identifier, also after an unchanged file", async () => {
  await load([cpe]);
  expect(await sync(new Response(recorded, { headers: { etag: '"a"' } }))).toMatchObject({
    result: "succeeded",
    records: { inserted: 2 },
  });
  expect((await page())?.lifecycle).toEqual([]);

  // A newly added Identifier gets its data on the next Sync, even a 304.
  await load([cpe, { "endoflife-date": "php" }]);
  expect(await sync(new Response(null, { status: 304 }))).toMatchObject({ result: "succeeded" });
  const built = await page();
  expect(built?.lifecycle.map((c) => c.cycle)).toEqual(["8.6", "8.5", "4.0"]);
  expect(built?.releases[0]).toEqual({
    version: "8.6.1",
    releasedOn: "2026-12-17",
    url: "https://www.php.net/ChangeLog-8.php#8.6.1",
  });
  expect(built?.identifiers.map((i) => i.label)).toContain("endoflife-date php");

  // A Catalog load applies a removed, then restored, Identifier without a Sync.
  await load([cpe]);
  expect(await page()).toMatchObject({ lifecycle: [], releases: [] });
  await load([cpe, { "endoflife-date": "php" }]);
  expect((await page())?.lifecycle).toHaveLength(3);
});

test("orders same-day releases by version number, and names an unknown product", async () => {
  await load([cpe, { "endoflife-date": "node" }]);
  const release = (name: string) => ({
    name,
    releaseDate: "2026-01-01",
    isLts: false,
    isEol: false,
    latest: { name: `${name}.0`, date: "2026-02-01" },
  });
  const body = JSON.stringify({ result: [{ name: "x", releases: [release("9"), release("26")] }] });
  const { logger, messages: logged } = captureLogMessages();
  await sync(new Response(body), logger);
  expect(logged.join("\n")).toContain('no product named "node"');

  await load([cpe, { "endoflife-date": "x" }]);
  expect((await page())?.lifecycle.map((c) => c.cycle)).toEqual(["26", "9"]);
  expect((await page())?.releases.map((r) => r.version)).toEqual(["26.0", "9.0"]);
});
