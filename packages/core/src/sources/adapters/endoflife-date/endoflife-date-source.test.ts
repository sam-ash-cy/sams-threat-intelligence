import { describe, expect, test } from "bun:test";
import { syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import type { SourceFetchError } from "../../source-fetch-error.ts";
import {
  ENDOFLIFE_DATE_URL,
  type EndoflifeProduct,
  endoflifeDateSource,
  MAX_ENDOFLIFE_BAD_PRODUCTS,
} from "./endoflife-date-source.ts";

/** php and nodejs from the real file of 2026-12-24, three cycles each. */
const recorded = await Bun.file(new URL("./fixtures/products-full.json", import.meta.url)).json();

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { etag: '"abc"' } });
const sync = (response: Response) =>
  syncSourceWithFakes(endoflifeDateSource, {
    routes: { [ENDOFLIFE_DATE_URL]: response },
    now: new Date("2026-12-24T12:00:00Z"),
  });

test("is a well-formed Source with no key", () => {
  expect(() => checkSourceDefinition(endoflifeDateSource)).not.toThrow();
  expect(endoflifeDateSource.key).toBe("none");
});

test("yields one record per product with each cycle's dates, versions and links only", async () => {
  const result = await sync(json(recorded));
  expect(result.error).toBeUndefined();
  expect(result.drafts.map((d) => d.externalId)).toEqual(["php", "nodejs"]);
  expect((result.drafts[0]?.payload as EndoflifeProduct | undefined)?.cycles[0]).toEqual({
    cycle: "8.6",
    releasedOn: "2026-11-19",
    latestVersion: "8.6.1",
    latestOn: "2026-12-17",
    latestUrl: "https://www.php.net/ChangeLog-8.php#8.6.1",
    supportUntil: "2028-12-31",
    eol: "2030-12-31",
    lts: false,
  });
  // Ended, with no date stated.
  expect((result.drafts[1]?.payload as EndoflifeProduct | undefined)?.cycles[2]).toMatchObject({
    supportUntil: "yes",
    eol: "yes",
  });
  expect(result.validators.etag).toBe('"abc"');
});

test("an empty latest version is no version, an unsafe link no link, an untracked date null", async () => {
  const release = { name: "1", isLts: false, isEol: false, eolFrom: null };
  const result = await sync(
    json({
      result: [
        { name: "a", releases: [{ ...release, latest: { name: "", date: null, link: null } }] },
        {
          name: "b",
          releases: [{ ...release, latest: { name: "1.0", link: "javascript:alert(1)" } }],
        },
      ],
    }),
  );
  expect(result.drafts.map((d) => (d.payload as EndoflifeProduct).cycles[0])).toMatchObject([
    { latestVersion: null, supportUntil: null, eol: "no" },
    { latestVersion: "1.0", latestUrl: null },
  ]);
});

test("leaves out a broken product and records it", async () => {
  const result = await sync(json({ result: [{ name: "Unicorn!" }, ...recorded.result] }));
  expect(result.drafts).toHaveLength(2);
  expect(result.skips.map((s) => s.key)).toEqual(["item-0"]);
});

describe("a broken download fails the Sync without quoting upstream text", () => {
  const tooManyBad = Array.from({ length: MAX_ENDOFLIFE_BAD_PRODUCTS + 1 }, () => "unicorn");
  test.each([
    ["not JSON", new Response("unicorn")],
    ["another shape", json({ unicorn: true })],
    ["no products", json({ result: [] })],
    ["too many bad products", json({ result: [...recorded.result, ...tooManyBad] })],
  ])("%s", async (_, response) => {
    const result = await sync(response);
    expect((result.error as SourceFetchError).failure).toBe("invalid-response");
    expect((result.error as Error).message).not.toContain("unicorn");
    expect(result.cursor).toBeUndefined();
  });
});
