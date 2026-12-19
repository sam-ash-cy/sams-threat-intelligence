import { describe, expect, test } from "bun:test";
import {
  type FakeFetchCall,
  type FakeRoute,
  jsonResponse,
  type SyncWithFakesOptions,
  syncSourceWithFakes,
} from "@sti/testing";
import type { Identifier } from "../../../domain/identifier.ts";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import querybatchFixture from "./fixtures/querybatch-drupal-core-and-unknown-package.json";
import drupalCore2018002 from "./fixtures/vuln-DRUPAL-CORE-2018-002.json";
import vulnNotFound from "./fixtures/vuln-not-found.json";
import {
  MAX_PAGE_ROUNDS,
  MAX_QUERIES_PER_BATCH,
  MAX_RETRIED_IDS,
  OSV_QUERYBATCH_URL,
  osvEcosystemName,
  osvSource,
  osvVulnerabilityUrl,
} from "./osv-source.ts";

const NOW = new Date("2026-12-19T13:50:00Z");
const QUERYBATCH = `POST ${OSV_QUERYBATCH_URL}`;

const drupalCore: Identifier = { kind: "package", ecosystem: "Packagist", name: "drupal/core" };
const unknownPackage: Identifier = {
  kind: "package",
  ecosystem: "Packagist",
  name: "nonexistent/zzz-nothing",
};
const laravel: Identifier = { kind: "package", ecosystem: "packagist", name: "laravel/framework" };

/** The recorded Drupal record under another ID, for tests that need more than one record. */
const recordWithId = (id: string, modified = drupalCore2018002.modified) => ({
  ...drupalCore2018002,
  id,
  modified,
});

const bodyOf = (call: FakeFetchCall) =>
  JSON.parse(call.body ?? "{}") as {
    queries: { package: { ecosystem: string; name: string }; page_token?: string }[];
  };

/** Runs a Sync against fakes; a Sync that fails rejects, as it does in the runner. */
async function runSync(options: SyncWithFakesOptions) {
  const run = await syncSourceWithFakes(osvSource, options);
  if (run.error !== undefined) throw run.error;
  return run;
}

async function failureOf(promise: Promise<unknown>): Promise<SourceFetchError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SourceFetchError) return error;
    throw error;
  }
  throw new Error("expected the Sync to fail");
}

test("is a well-formed per-Product Source", () => {
  expect(() => checkSourceDefinition(osvSource)).not.toThrow();
  expect(osvSource.allowedHosts).toEqual(["api.osv.dev"]);
});

test("spells ecosystems the way OSV does, and builds safe vulnerability URLs", () => {
  expect(osvEcosystemName("packagist")).toBe("Packagist");
  expect(osvEcosystemName("PYPI")).toBe("PyPI");
  expect(osvEcosystemName("debian:12")).toBe("Debian:12");
  expect(osvEcosystemName("Composer")).toBeUndefined();
  expect(osvVulnerabilityUrl("GHSA-7fh9-933g-885p")).toBe(
    "https://api.osv.dev/v1/vulns/GHSA-7fh9-933g-885p",
  );
  expect(() => osvVulnerabilityUrl("../../admin")).toThrow();
});

describe("a first Sync", () => {
  test("queries every package Identifier and fetches every vulnerability listed", async () => {
    const run = await runSync({
      now: NOW,
      identifiers: [
        drupalCore,
        unknownPackage,
        drupalCore, // repeated: queried once
        { kind: "cpe", cpe: "cpe:2.3:a:drupal:drupal:*:*:*:*:*:*:*:*" }, // not for OSV
      ],
      routes: {
        [QUERYBATCH]: jsonResponse(querybatchFixture),
        [osvVulnerabilityUrl("DRUPAL-CORE-2018-001")]: jsonResponse(vulnNotFound, { status: 404 }),
        [osvVulnerabilityUrl("DRUPAL-CORE-2018-002")]: jsonResponse(drupalCore2018002),
        [osvVulnerabilityUrl("GHSA-297x-j9pm-xjgg")]: jsonResponse(
          recordWithId("GHSA-297x-j9pm-xjgg"),
        ),
      },
    });
    expect(bodyOf(run.calls[0] as FakeFetchCall).queries).toEqual([
      { package: { ecosystem: "Packagist", name: "drupal/core" } },
      { package: { ecosystem: "Packagist", name: "nonexistent/zzz-nothing" } },
    ]);
    expect(run.drafts.map((d) => d.externalId)).toEqual([
      "DRUPAL-CORE-2018-002", // 2018-001 answered 404 and is skipped
      "GHSA-297x-j9pm-xjgg",
    ]);
    expect(run.drafts[0]).toEqual({
      sourceId: "osv",
      externalId: "DRUPAL-CORE-2018-002",
      payload: drupalCore2018002,
      modifiedAt: new Date("2025-12-10T23:41:01.770Z"),
    });
    expect(run.cursor).toEqual({
      since: "2026-12-19T13:50:00.000Z",
      packages: ["Packagist:drupal/core", "Packagist:nonexistent/zzz-nothing"],
      retry: ["DRUPAL-CORE-2018-001"], // answered 404: asked for again next Sync
    });
    expect(run.notes).toEqual(["1 listed record(s) answered 404; asking again next Sync"]);
  });

  test("with no package Identifiers OSV can answer, sends nothing", async () => {
    const run = await runSync({
      now: NOW,
      identifiers: [
        { kind: "wordpress-plugin", slug: "elementor" },
        // An ecosystem OSV does not know could make it refuse the whole batch.
        { kind: "package", ecosystem: "Composer", name: "foo/bar" },
      ],
      routes: {},
    });
    expect(run.calls).toEqual([]);
    expect(run.cursor).toEqual({ since: "2026-12-19T13:50:00.000Z", packages: [], retry: [] });
    expect(run.notes).toEqual([
      'left out 1 package(s) in "Composer", an ecosystem OSV does not know',
    ]);
  });

  test("an unknown ecosystem is left out of the batch, and the rest are still sent", async () => {
    const run = await runSync({
      now: NOW,
      identifiers: [
        { kind: "package", ecosystem: "Composer", name: "foo/bar" },
        drupalCore,
        { kind: "package", ecosystem: "Composer", name: "foo/baz" },
      ],
      routes: { [QUERYBATCH]: jsonResponse({ results: [{}] }) },
    });
    expect(bodyOf(run.calls[0] as FakeFetchCall).queries).toEqual([
      { package: { ecosystem: "Packagist", name: "drupal/core" } },
    ]);
    expect(run.notes).toEqual([
      'left out 2 package(s) in "Composer", an ecosystem OSV does not know',
    ]);
    expect(run.cursor).toMatchObject({ packages: ["Packagist:drupal/core"] });
  });

  test("a package OSV knows nothing about yields nothing", async () => {
    const run = await runSync({
      now: NOW,
      identifiers: [unknownPackage],
      routes: { [QUERYBATCH]: jsonResponse({ results: [{}] }) },
    });
    expect(run.drafts).toEqual([]);
    expect(run.calls).toHaveLength(1);
  });
});

describe("a later Sync", () => {
  test("fetches only what changed since the last Sync, and everything for a new package", async () => {
    const run = await runSync({
      now: NOW,
      cursor: { since: "2026-12-19T12:00:00.000Z", packages: ["Packagist:drupal/core"] },
      identifiers: [drupalCore, laravel],
      routes: {
        [QUERYBATCH]: jsonResponse({
          results: [
            {
              vulns: [
                { id: "DRUPAL-CORE-2018-002", modified: "2025-12-10T23:41:01.770409Z" },
                { id: "GHSA-new0-0000-0001", modified: "2026-12-19T12:30:00Z" },
                // Modified before the last Sync, but within the overlap: OSV may index late.
                { id: "GHSA-late-0000-0002", modified: "2026-12-18T20:00:00Z" },
              ],
            },
            { vulns: [{ id: "GHSA-old0-0000-0003", modified: "2021-01-01T00:00:00Z" }] },
          ],
        }),
        [osvVulnerabilityUrl("GHSA-new0-0000-0001")]: jsonResponse(
          recordWithId("GHSA-new0-0000-0001", "2026-12-19T12:30:00Z"),
        ),
        [osvVulnerabilityUrl("GHSA-late-0000-0002")]: jsonResponse(
          recordWithId("GHSA-late-0000-0002", "2026-12-18T20:00:00Z"),
        ),
        [osvVulnerabilityUrl("GHSA-old0-0000-0003")]: jsonResponse(
          recordWithId("GHSA-old0-0000-0003", "2021-01-01T00:00:00Z"),
        ),
      },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual([
      "GHSA-new0-0000-0001",
      "GHSA-late-0000-0002",
      "GHSA-old0-0000-0003", // laravel/framework is new to this Sync
    ]);
    expect(run.cursor).toEqual({
      since: "2026-12-19T13:50:00.000Z",
      packages: ["Packagist:drupal/core", "Packagist:laravel/framework"],
      retry: [],
    });
  });

  test("asks again for a record that answered 404 last time, however old", async () => {
    const run = await runSync({
      now: NOW,
      cursor: {
        since: "2026-12-19T12:00:00.000Z",
        packages: ["Packagist:drupal/core"],
        retry: ["DRUPAL-CORE-2018-002"],
      },
      identifiers: [drupalCore],
      routes: {
        [QUERYBATCH]: jsonResponse({
          results: [{ vulns: [{ id: "DRUPAL-CORE-2018-002", modified: "2025-12-10T23:41:01Z" }] }],
        }),
        [osvVulnerabilityUrl("DRUPAL-CORE-2018-002")]: jsonResponse(drupalCore2018002),
      },
    });
    expect(run.drafts.map((d) => d.externalId)).toEqual(["DRUPAL-CORE-2018-002"]);
    expect(run.cursor).toMatchObject({ retry: [] });
  });

  test("a record that keeps answering 404 stays in the retry list until it is served", async () => {
    const cursor = {
      since: "2026-12-19T12:00:00.000Z",
      packages: ["Packagist:drupal/core"],
      retry: ["DRUPAL-CORE-2018-002"],
    };
    const listed = jsonResponse({
      results: [{ vulns: [{ id: "DRUPAL-CORE-2018-002", modified: "2025-12-10T23:41:01Z" }] }],
    });
    const run = await runSync({
      now: NOW,
      cursor,
      identifiers: [drupalCore],
      routes: {
        [QUERYBATCH]: listed,
        [osvVulnerabilityUrl("DRUPAL-CORE-2018-002")]: jsonResponse(vulnNotFound, { status: 404 }),
      },
    });
    expect(run.cursor).toMatchObject({ retry: ["DRUPAL-CORE-2018-002"] });
  });

  test("a record the runner would refuse is left out and noted, and the rest are kept", async () => {
    const huge = { ...recordWithId("GHSA-huge-0000-0000"), details: "x".repeat(3 * 1024 * 1024) };
    const withNul = { ...recordWithId("GHSA-nul0-0000-0000"), details: "a \u0000 b" };
    const run = await runSync({
      now: NOW,
      identifiers: [drupalCore],
      routes: {
        [QUERYBATCH]: jsonResponse({
          results: [
            {
              vulns: ["GHSA-huge-0000-0000", "GHSA-nul0-0000-0000", "DRUPAL-CORE-2018-002"].map(
                (id) => ({ id, modified: "2026-12-19T00:00:00Z" }),
              ),
            },
          ],
        }),
        [osvVulnerabilityUrl("GHSA-huge-0000-0000")]: jsonResponse(huge),
        [osvVulnerabilityUrl("GHSA-nul0-0000-0000")]: jsonResponse(withNul),
        [osvVulnerabilityUrl("DRUPAL-CORE-2018-002")]: jsonResponse(drupalCore2018002),
      },
    });
    expect(run.error).toBeUndefined();
    expect(run.drafts.map((d) => d.externalId)).toEqual(["DRUPAL-CORE-2018-002"]);
    expect(run.notes).toEqual([
      "left out 2 record(s) too large or not storable: GHSA-huge-0000-0000, GHSA-nul0-0000-0000",
    ]);
    expect(run.skips).toEqual([
      { kind: "skipped-record", key: "GHSA-huge-0000-0000", reason: "not-storable" },
      { kind: "skipped-record", key: "GHSA-nul0-0000-0000", reason: "not-storable" },
    ]);
  });

  test("keeps at most MAX_RETRIED_IDS records to ask for again", async () => {
    const ids = Array.from({ length: MAX_RETRIED_IDS + 5 }, (_, i) => `PYSEC-2026-${i}`);
    const routes: Record<string, FakeRoute> = {
      [QUERYBATCH]: jsonResponse({
        results: [{ vulns: ids.map((id) => ({ id, modified: "2026-12-19T00:00:00Z" })) }],
      }),
    };
    for (const id of ids)
      routes[osvVulnerabilityUrl(id)] = jsonResponse(vulnNotFound, { status: 404 });
    const run = await runSync({
      now: NOW,
      identifiers: [{ kind: "package", ecosystem: "PyPI", name: "example" }],
      routes,
    });
    const retry = (run.cursor as { retry: string[] }).retry;
    expect(retry).toHaveLength(MAX_RETRIED_IDS);
    // The ones over the limit are not asked for again, so they are recorded as left out.
    expect(run.skips).toEqual(
      ids
        .slice(MAX_RETRIED_IDS)
        .map((key) => ({ kind: "skipped-record", key, reason: "not-served" })),
    );
    expect(run.notes).toEqual([
      `${MAX_RETRIED_IDS + 5} listed record(s) answered 404; asking again next Sync (5 over the limit of ${MAX_RETRIED_IDS} dropped)`,
    ]);
  });

  test("an unreadable cursor is treated as a first Sync", async () => {
    const run = await runSync({
      now: NOW,
      cursor: "garbage",
      identifiers: [drupalCore],
      routes: {
        [QUERYBATCH]: jsonResponse({
          results: [{ vulns: [{ id: "DRUPAL-CORE-2018-002", modified: "2020-01-01T00:00:00Z" }] }],
        }),
        [osvVulnerabilityUrl("DRUPAL-CORE-2018-002")]: jsonResponse(drupalCore2018002),
      },
    });
    expect(run.drafts).toHaveLength(1);
  });
});

describe("paging", () => {
  test("follows next_page_token for just the queries that have more", async () => {
    const pages: FakeRoute = (call) => {
      const { queries } = bodyOf(call);
      if (queries.length === 2) {
        return jsonResponse({
          results: [
            {
              vulns: [{ id: "GHSA-page-0000-0001", modified: "2026-01-01T00:00:00Z" }],
              next_page_token: "t-2",
            },
            { vulns: [{ id: "GHSA-page-0000-0002", modified: "2026-01-01T00:00:00Z" }] },
          ],
        });
      }
      expect(queries).toEqual([
        { package: { ecosystem: "Packagist", name: "drupal/core" }, page_token: "t-2" },
      ]);
      return jsonResponse({
        results: [{ vulns: [{ id: "GHSA-page-0000-0003", modified: "2026-01-01T00:00:00Z" }] }],
      });
    };
    const routes: Record<string, FakeRoute> = { [QUERYBATCH]: pages };
    for (const n of [1, 2, 3]) {
      const id = `GHSA-page-0000-000${n}`;
      routes[osvVulnerabilityUrl(id)] = jsonResponse(recordWithId(id));
    }
    const run = await runSync({
      now: NOW,
      identifiers: [drupalCore, laravel],
      routes,
    });
    expect(run.drafts.map((d) => d.externalId).sort()).toEqual([
      "GHSA-page-0000-0001",
      "GHSA-page-0000-0002",
      "GHSA-page-0000-0003",
    ]);
    expect(run.calls.filter((c) => c.method === "POST")).toHaveLength(2);
  });

  test("splits more than 1,000 packages into several batches", async () => {
    const many: Identifier[] = Array.from({ length: MAX_QUERIES_PER_BATCH + 1 }, (_, i) => ({
      kind: "package",
      ecosystem: "npm",
      name: `package-${String(i).padStart(4, "0")}`,
    }));
    const run = await runSync({
      now: NOW,
      identifiers: many,
      routes: {
        [QUERYBATCH]: (call) => jsonResponse({ results: bodyOf(call).queries.map(() => ({})) }),
      },
    });
    expect(run.calls.map((c) => bodyOf(c).queries.length)).toEqual([MAX_QUERIES_PER_BATCH, 1]);
  });

  test("fails rather than page forever", async () => {
    const error = await failureOf(
      runSync({
        now: NOW,
        identifiers: [drupalCore],
        routes: { [QUERYBATCH]: jsonResponse({ results: [{ next_page_token: "again" }] }) },
      }),
    );
    expect(error.message).toBe("api.osv.dev/v1/querybatch kept paging past the limit");
    expect(MAX_PAGE_ROUNDS).toBe(50);
  });
});

describe("malformed responses fail the Sync with a safe message", () => {
  async function failingWith(routes: Record<string, FakeRoute>) {
    return failureOf(runSync({ now: NOW, identifiers: [drupalCore], routes }));
  }
  const listsOne = jsonResponse({
    results: [{ vulns: [{ id: "DRUPAL-CORE-2018-002", modified: "2026-01-01T00:00:00Z" }] }],
  });
  const vulnUrl = osvVulnerabilityUrl("DRUPAL-CORE-2018-002");

  test("a querybatch answer with the wrong number of results, or of the wrong shape", async () => {
    expect((await failingWith({ [QUERYBATCH]: jsonResponse({ results: [] }) })).message).toBe(
      "api.osv.dev/v1/querybatch did not have the expected shape",
    );
    const badId = jsonResponse({
      results: [{ vulns: [{ id: "../x", modified: "2026-01-01T00:00:00Z" }] }],
    });
    expect((await failingWith({ [QUERYBATCH]: badId })).failure).toBe("invalid-response");
  });

  test("a body that is not JSON", async () => {
    const error = await failingWith({
      [QUERYBATCH]: new Response("<html>Service Unavailable</html>"),
    });
    expect(error.failure).toBe("invalid-response");
    expect(error.message).not.toContain("html");
  });

  test("a vulnerability of the wrong shape, or under another ID", async () => {
    expect(
      (
        await failingWith({
          [QUERYBATCH]: listsOne,
          [vulnUrl]: jsonResponse({ id: "DRUPAL-CORE-2018-002" }),
        })
      ).message,
    ).toBe("api.osv.dev/v1/vulns/DRUPAL-CORE-2018-002 did not have the expected shape");
    expect(
      (
        await failingWith({
          [QUERYBATCH]: listsOne,
          [vulnUrl]: jsonResponse(recordWithId("GHSA-other")),
        })
      ).message,
    ).toContain("returned a different vulnerability");
  });
});

describe("rate limits", () => {
  test("waits as long as Retry-After asks on a 429, then carries on", async () => {
    const run = await runSync({
      now: NOW,
      identifiers: [unknownPackage],
      routes: {
        [QUERYBATCH]: [
          new Response(null, { status: 429, headers: { "retry-after": "5" } }),
          jsonResponse({ results: [{}] }),
        ],
      },
    });
    expect(run.calls).toHaveLength(2);
    expect(run.elapsedMs).toBe(5_000);
    expect(run.drafts).toEqual([]);
  });

  test("fails the Sync when asked to wait too long", async () => {
    const error = await failureOf(
      runSync({
        now: NOW,
        identifiers: [unknownPackage],
        routes: {
          [QUERYBATCH]: new Response(null, { status: 429, headers: { "retry-after": "900" } }),
        },
      }),
    );
    expect(error.failure).toBe("rate-limited");
  });
});
