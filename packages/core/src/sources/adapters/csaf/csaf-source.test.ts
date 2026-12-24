import { expect, test } from "bun:test";
import { jsonResponse, syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import { cisaIcsCsafSource, siemensCsafSource } from "./csaf-source.ts";
import feed from "./fixtures/siemens-feed.json" with { type: "json" };
import ssa from "./fixtures/ssa-810379.json" with { type: "json" };

const NOW = new Date("2026-12-24T12:00:00Z");
const FEED_URL = "https://cert-portal.siemens.com/productcert/csaf/ssa-feed-tlp-white.json";
const DOC_URL = "https://cert-portal.siemens.com/productcert/csaf/ssa-810379.json";

test("each provider is a well-formed Source with its terms (ADR-0043, ADR-0046)", () => {
  for (const source of [siemensCsafSource, cisaIcsCsafSource]) {
    expect(() => checkSourceDefinition(source)).not.toThrow();
    expect(source.matchesOn).toEqual(["cpe", "package"]);
    expect(source.terms.review).toBe("needs-review");
  }
});

test("the first Sync reads the documents of the last 90 days, one Source Record per CVE", async () => {
  const result = await syncSourceWithFakes(siemensCsafSource, {
    routes: { [FEED_URL]: jsonResponse(feed), [DOC_URL]: jsonResponse(ssa) },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  // SSA-163226 was last updated in 2021, before the first Sync's window.
  expect(result.calls.map((c) => c.url)).toEqual([FEED_URL, DOC_URL]);
  expect(result.drafts.map((d) => d.externalId)).toEqual(["SSA-810379/CVE-2026-114938"]);
  const payload = result.drafts[0]?.payload as { products: { productId: string }[] };
  expect(payload.products.map((p) => p.productId)).toEqual([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
  ]);
  expect(result.drafts[0]?.modifiedAt?.toISOString()).toBe("2026-12-21T00:00:00.000Z");
  expect(result.cursor).toEqual({ updatedSince: "2026-12-21T00:00:00.000Z" });
});

test("a later Sync reads the last day again, since Siemens writes dates without a time", async () => {
  const result = await syncSourceWithFakes(siemensCsafSource, {
    routes: { [FEED_URL]: jsonResponse(feed), [DOC_URL]: jsonResponse(ssa) },
    cursor: { updatedSince: "2026-12-21T00:00:00.000Z" },
    now: NOW,
  });
  expect(result.drafts).toHaveLength(1);
  expect(result.cursor).toEqual({ updatedSince: "2026-12-21T00:00:00.000Z" });
});

test("records a missing, invalid or non-public document as skipped and goes on", async () => {
  const notPublic = {
    ...ssa,
    document: { ...ssa.document, distribution: { tlp: { label: "AMBER" } } },
  };
  for (const [answer, reason] of [
    [new Response("gone", { status: 404 }), "not-published"],
    [new Response("forbidden", { status: 403 }), "not-published"],
    [new Response("not json", { status: 200 }), "invalid"],
    [jsonResponse({ document: {} }), "invalid"],
    [jsonResponse(notPublic), "not-public"],
  ] as const) {
    const result = await syncSourceWithFakes(siemensCsafSource, {
      routes: { [FEED_URL]: jsonResponse(feed), [DOC_URL]: answer },
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts).toEqual([]);
    expect(result.skips).toEqual([{ kind: "skipped-record", key: "SSA-810379", reason }]);
  }
});

test("never follows a feed link to another host or outside the provider's folder", async () => {
  const entry = feed.feed.entry[0];
  const elsewhere = {
    feed: {
      entry: [
        { ...entry, link: [{ rel: "self", href: "https://evil.test/ssa-810379.json" }] },
        { ...entry, link: [{ rel: "self", href: "http://cert-portal.siemens.com/x.json" }] },
        { ...entry, link: [{ rel: "self", href: "https://cert-portal.siemens.com/other/x.json" }] },
        {
          ...entry,
          link: [
            { rel: "self", href: "https://cert-portal.siemens.com/productcert/csaf/../../x.json" },
          ],
        },
      ],
    },
  };
  const result = await syncSourceWithFakes(siemensCsafSource, {
    routes: { [FEED_URL]: jsonResponse(elsewhere) },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.calls).toHaveLength(1);
  expect(result.notes).toEqual(["left out 4 feed entries without a usable ID, date or link"]);
});

test("fails the Sync when the feed is not a ROLIE feed", async () => {
  const result = await syncSourceWithFakes(siemensCsafSource, {
    routes: { [FEED_URL]: jsonResponse({ items: [] }) },
    now: NOW,
  });
  expect(result.error).toBeInstanceOf(Error);
  expect(result.cursor).toBeUndefined();
});

test("a future date in the feed does not move the cursor past now", async () => {
  const entry = feed.feed.entry[0];
  const future = { feed: { entry: [{ ...entry, updated: "2099-01-01T00:00:00Z" }] } };
  const result = await syncSourceWithFakes(siemensCsafSource, {
    routes: { [FEED_URL]: jsonResponse(future), [DOC_URL]: jsonResponse(ssa) },
    now: NOW,
  });
  expect(result.drafts).toHaveLength(1);
  expect(result.cursor).toEqual({ updatedSince: NOW.toISOString() });
});
