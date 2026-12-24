import { expect, test } from "bun:test";
import { jsonResponse, syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import december from "./fixtures/2026-Dec.json" with { type: "json" };
import updates from "./fixtures/updates.json" with { type: "json" };
import { MSRC_UPDATES_URL, msrcDocumentUrl, msrcSource, readMsrcDocument } from "./msrc-source.ts";

const NOW = new Date("2026-12-24T12:00:00Z");
const DEC = msrcDocumentUrl("2026-Dec");
const NOV = msrcDocumentUrl("2026-Nov");
const OLD = msrcDocumentUrl("2016-Dec");

test("is a well-formed Source that matches by CPE, with terms needing review", () => {
  expect(() => checkSourceDefinition(msrcSource)).not.toThrow();
  expect(msrcSource.matchesOn).toEqual(["cpe"]);
  expect(msrcSource.terms.review).toBe("needs-review");
});

test("reads the months released since the cursor, oldest first, one record per CVE", async () => {
  const result = await syncSourceWithFakes(msrcSource, {
    routes: {
      [MSRC_UPDATES_URL]: jsonResponse(updates),
      [NOV]: jsonResponse({ ProductTree: { FullProductName: [] }, Vulnerability: [] }),
      [DEC]: jsonResponse(december),
    },
    cursor: { releasedSince: "2026-12-01T00:00:00.000Z" },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  // 2016-Dec was re-released before the cursor; it is not read again.
  expect(result.calls.map((c) => c.url)).toEqual([MSRC_UPDATES_URL, NOV, DEC]);
  // ADV260002 is not a CVE, so it has no Alias to merge by.
  expect(result.drafts.map((d) => d.externalId)).toEqual([
    "2026-Dec/CVE-2026-105019",
    "2026-Dec/CVE-2026-122187",
  ]);
  expect(result.cursor).toEqual({ releasedSince: "2026-12-23T08:00:00.000Z" });
});

test("the first Sync goes back 90 days, and an unchanged list reads nothing more", async () => {
  const first = await syncSourceWithFakes(msrcSource, {
    routes: {
      [MSRC_UPDATES_URL]: jsonResponse(updates),
      [OLD]: new Response("missing", { status: 404 }),
      [NOV]: jsonResponse(december),
      [DEC]: jsonResponse(december),
    },
    now: NOW,
  });
  expect(first.calls.map((c) => c.url)).toEqual([MSRC_UPDATES_URL, OLD, NOV, DEC]);
  expect(first.skips).toEqual([
    { kind: "skipped-record", key: "2016-Dec", reason: "not-published" },
  ]);
  const again = await syncSourceWithFakes(msrcSource, {
    routes: { [MSRC_UPDATES_URL]: jsonResponse(updates) },
    cursor: first.cursor ?? null,
    now: NOW,
  });
  expect(again.calls).toHaveLength(1);
  expect(again.drafts).toEqual([]);
});

test("records a month of the wrong shape as skipped", async () => {
  const result = await syncSourceWithFakes(msrcSource, {
    routes: {
      [MSRC_UPDATES_URL]: jsonResponse({ value: [updates.value[1]] }),
      [DEC]: jsonResponse({ Vulnerability: "no" }),
    },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.skips).toEqual([{ kind: "skipped-record", key: "2026-Dec", reason: "invalid" }]);
});

test("refuses an update list of the wrong shape", async () => {
  const result = await syncSourceWithFakes(msrcSource, {
    routes: { [MSRC_UPDATES_URL]: jsonResponse({ nope: 1 }) },
    now: NOW,
  });
  expect(result.error).toBeInstanceOf(Error);
});

test("leaves out list entries with a month ID that is not plain or no date, and reads the rest", async () => {
  const result = await syncSourceWithFakes(msrcSource, {
    routes: {
      [MSRC_UPDATES_URL]: jsonResponse({
        value: [
          { ID: "../x", CurrentReleaseDate: "2026-12-23T00:00:00Z" },
          { ID: "2026-Nov", CurrentReleaseDate: null },
          updates.value[1],
        ],
      }),
      [DEC]: jsonResponse(december),
    },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  expect(result.calls.map((c) => c.url)).toEqual([MSRC_UPDATES_URL, DEC]);
  expect(result.notes).toContain("left out 2 update list entries without a usable ID or date");
});

test("skips a month that is refused or not JSON, and a future date does not move the cursor past now", async () => {
  for (const answer of [new Response("forbidden", { status: 403 }), new Response("<html>")]) {
    const result = await syncSourceWithFakes(msrcSource, {
      routes: {
        [MSRC_UPDATES_URL]: jsonResponse({
          value: [{ ID: "2026-Dec", CurrentReleaseDate: "2099-01-01T00:00:00Z" }],
        }),
        [DEC]: answer,
      },
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.skips).toHaveLength(1);
    expect(result.cursor).toEqual({ releasedSince: NOW.toISOString() });
  }
});

test("leaves out an odd product but keeps the month", () => {
  const products = [{ ProductID: "x", Value: null }, ...december.ProductTree.FullProductName];
  const records = readMsrcDocument("2026-Dec", {
    ...december,
    ProductTree: { ...december.ProductTree, FullProductName: products },
  });
  expect(records).toHaveLength(2);
});

test("resolves each CVE's Known Affected products with their CPEs", () => {
  const records = readMsrcDocument("2026-Dec", december);
  expect(records?.[1]?.products).toEqual([
    {
      productId: "23784-22048",
      name: "msquic.openssl on Linux",
      cpe: "cpe:2.3:a:microsoft:msquic.openssl:*:*:*:*:*:*:*:*",
    },
  ]);
});
