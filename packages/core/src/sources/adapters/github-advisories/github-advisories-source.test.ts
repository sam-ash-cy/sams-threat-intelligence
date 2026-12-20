import { describe, expect, test } from "bun:test";
import { type FakeRoute, jsonResponse, syncSourceWithFakes } from "@sti/testing";
import { checkSourceDefinition } from "../../source.ts";
import { SourceFetchError } from "../../source-fetch-error.ts";
import page1 from "./fixtures/advisories-page-1.json" with { type: "json" };
import page2 from "./fixtures/advisories-page-2.json" with { type: "json" };
import {
  GITHUB_PAGES_PER_SYNC_WITHOUT_TOKEN,
  githubAdvisoriesSource,
  githubAdvisoriesUrl,
  nextPageCursor,
} from "./github-advisories-source.ts";

const NOW = new Date("2026-12-19T12:00:00.000Z");
const FIRST_SINCE = "2025-12-19T12:00:00Z"; // 365 days before NOW
const AFTER = "Y3Vyc29yOnYyOpK0MjAyNi0xMi0wMlQwODowMDowNVrOAAYVrg==";

/** A page as GitHub sends it, with the Link header pointing at the next one. */
function pageResponse(body: unknown, nextAfter?: string): Response {
  const headers: Record<string, string> = {
    "x-ratelimit-limit": "60",
    "x-ratelimit-remaining": "58",
  };
  if (nextAfter !== undefined) {
    const next = new URL(githubAdvisoriesUrl(FIRST_SINCE));
    next.searchParams.set("after", nextAfter);
    headers["link"] = `<${next.href}>; rel="next"`;
  }
  return jsonResponse(body, { headers });
}

const twoPages = (overrides: Record<string, FakeRoute> = {}): Record<string, FakeRoute> => ({
  [githubAdvisoriesUrl(FIRST_SINCE)]: pageResponse(page1, AFTER),
  [githubAdvisoriesUrl(FIRST_SINCE, AFTER)]: pageResponse(page2),
  ...overrides,
});

const rateLimited403 = (headers: Record<string, string>) =>
  jsonResponse({ message: "API rate limit exceeded for 203.0.113.9." }, { status: 403, headers });

test("is a well-formed Source with the CC BY 4.0 attribution (ADR-0014)", () => {
  expect(() => checkSourceDefinition(githubAdvisoriesSource)).not.toThrow();
  expect(githubAdvisoriesSource.attribution.licence).toBe("CC BY 4.0");
  expect(githubAdvisoriesSource.attribution.notice).toContain(
    "creativecommons.org/licenses/by/4.0",
  );
  expect(githubAdvisoriesSource.key).toBe("optional");
});

test("asks for reviewed advisories updated since the cursor, oldest first", () => {
  const url = new URL(githubAdvisoriesUrl("2026-12-01T00:00:00Z", AFTER));
  expect(url.host).toBe("api.github.com");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    type: "reviewed",
    sort: "updated",
    direction: "asc",
    per_page: "100",
    updated: ">=2026-12-01T00:00:00Z",
    after: AFTER,
  });
});

describe("the Link header", () => {
  test("gives the next page's cursor, or null on the last page", () => {
    const next = `<https://api.github.com/advisories?per_page=100&after=${encodeURIComponent(AFTER)}>; rel="next"`;
    expect(nextPageCursor(next)).toBe(AFTER);
    expect(
      nextPageCursor(`<https://api.github.com/advisories?before=abc>; rel="prev", ${next}`),
    ).toBe(AFTER);
    expect(nextPageCursor(null)).toBeNull();
    expect(nextPageCursor('<https://api.github.com/advisories?before=abc>; rel="prev"')).toBeNull();
  });

  test.each([
    ["no cursor", '<https://api.github.com/advisories?per_page=100>; rel="next"'],
    ["an odd cursor", '<https://api.github.com/advisories?after=%3Cscript%3E>; rel="next"'],
    ["no URL", '<not a url>; rel="next"'],
  ])("refuses a next link with %s", (_, link) => {
    expect(() => nextPageCursor(link)).toThrow(SourceFetchError);
  });

  test("only the cursor is used: a link to another host never becomes a request", async () => {
    const elsewhere = `<https://evil.example/advisories?after=${encodeURIComponent(AFTER)}>; rel="next"`;
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages({
        [githubAdvisoriesUrl(FIRST_SINCE)]: jsonResponse(page1, { headers: { link: elsewhere } }),
      }),
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.calls.map((c) => new URL(c.url).host)).toEqual([
      "api.github.com",
      "api.github.com",
    ]);
  });
});

describe("a first Sync", () => {
  test("follows the pages, yields each advisory and returns the newest updated_at", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages(),
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts.map((d) => d.externalId)).toEqual([
      "GHSA-2c8f-qx4m-9w3r",
      "GHSA-7vj4-hp5m-c6xq",
      "GHSA-m9rw-5fq3-x8gv",
    ]);
    expect(result.drafts.every((d) => d.sourceId === "github-advisories")).toBeTrue();
    expect(result.drafts[1]?.payload).toEqual(page1[1]);
    expect(result.drafts[2]?.modifiedAt).toEqual(new Date("2026-12-05T16:50:12Z"));
    expect(result.cursor).toEqual({ updatedSince: "2026-12-05T16:50:12.000Z" });
  });

  test("sends GitHub's media type and API version, and no Authorization without a token", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages(),
      now: NOW,
    });
    for (const call of result.calls) {
      expect(call.headers.get("accept")).toBe("application/vnd.github+json");
      expect(call.headers.get("x-github-api-version")).toBe("2026-03-10");
      expect(call.headers.get("authorization")).toBeNull();
    }
  });

  test("with a token: sent as a Bearer header, never in the URL", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages(),
      now: NOW,
      key: "ghp_test",
    });
    expect(result.error).toBeUndefined();
    for (const call of result.calls) {
      expect(call.headers.get("authorization")).toBe("Bearer ghp_test");
      expect(call.url).not.toContain("ghp_test");
    }
  });

  test("no advisories: no drafts, and the cursor stays where the Sync started", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: { [githubAdvisoriesUrl(FIRST_SINCE)]: pageResponse([]) },
      now: NOW,
    });
    expect(result.drafts).toEqual([]);
    expect(result.cursor).toEqual({ updatedSince: "2025-12-19T12:00:00.000Z" });
  });
});

test("a later Sync asks from the saved cursor, rounded down to the second", async () => {
  const since = "2026-12-05T16:50:12Z";
  const result = await syncSourceWithFakes(githubAdvisoriesSource, {
    routes: { [githubAdvisoriesUrl(since)]: pageResponse(page2) },
    cursor: { updatedSince: "2026-12-05T16:50:12.500Z" },
    now: NOW,
  });
  expect(result.error).toBeUndefined();
  // The advisory at the cursor comes again; it is stored once.
  expect(result.drafts.map((d) => d.externalId)).toEqual(["GHSA-m9rw-5fq3-x8gv"]);
  expect(result.cursor).toEqual({ updatedSince: "2026-12-05T16:50:12.000Z" });
});

describe("rate limits", () => {
  test("without a token a Sync stops after its page budget and saves the page to carry on from", async () => {
    // Every page links to another: more history than one keyless hour allows.
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: {
        [githubAdvisoriesUrl(FIRST_SINCE)]: pageResponse(page1, AFTER),
        [githubAdvisoriesUrl(FIRST_SINCE, AFTER)]: pageResponse(page2, AFTER),
      },
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.calls).toHaveLength(GITHUB_PAGES_PER_SYNC_WITHOUT_TOKEN);
    expect(result.elapsedMs).toBe(0);
    expect(result.cursor).toEqual({ updatedSince: FIRST_SINCE, after: AFTER });
  });

  test("with a token the budget is larger and the limiter allows it without waiting", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: {
        [githubAdvisoriesUrl(FIRST_SINCE)]: pageResponse(page1, AFTER),
        [githubAdvisoriesUrl(FIRST_SINCE, AFTER)]: [
          ...Array.from({ length: 98 }, () => pageResponse(page2, AFTER)),
          pageResponse(page2),
        ],
      },
      now: NOW,
      key: "ghp_test",
    });
    expect(result.error).toBeUndefined();
    expect(result.calls).toHaveLength(100);
    expect(result.elapsedMs).toBe(0);
  });

  test("a 403 with x-ratelimit-remaining 0 after a page keeps that page's cursor", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages({
        [githubAdvisoriesUrl(FIRST_SINCE, AFTER)]: rateLimited403({
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(NOW.getTime() / 1000 + 1800),
        }),
      }),
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts).toHaveLength(2);
    expect(result.cursor).toEqual({ updatedSince: FIRST_SINCE, after: AFTER });
  });

  test("a 403 rate limit on the first page fails the Sync, saying how long to wait", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: {
        [githubAdvisoriesUrl(FIRST_SINCE)]: rateLimited403({
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(NOW.getTime() / 1000 + 1800),
        }),
      },
      now: NOW,
    });
    const error = result.error as SourceFetchError;
    expect(error).toBeInstanceOf(SourceFetchError);
    expect(error.failure).toBe("rate-limited");
    expect(error.retryAfterMs).toBe(1_800_000);
    expect(error.message).toContain("1800 s");
    expect(error.message).not.toContain("203.0.113.9");
  });

  test("a secondary-limit 403 with Retry-After is a rate limit too", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: { [githubAdvisoriesUrl(FIRST_SINCE)]: rateLimited403({ "retry-after": "60" }) },
      now: NOW,
    });
    expect((result.error as SourceFetchError).failure).toBe("rate-limited");
    expect((result.error as SourceFetchError).retryAfterMs).toBe(60_000);
  });

  test("a 403 that is not a rate limit fails as a plain HTTP error", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages({
        [githubAdvisoriesUrl(FIRST_SINCE, AFTER)]: jsonResponse({}, { status: 403 }),
      }),
      now: NOW,
    });
    expect((result.error as SourceFetchError).failure).toBe("http-status");
    expect(result.cursor).toBeUndefined();
  });

  test("a 429 with a short Retry-After is waited out by the fetch layer", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages({
        [githubAdvisoriesUrl(FIRST_SINCE)]: [
          jsonResponse({}, { status: 429, headers: { "retry-after": "20" } }),
          pageResponse(page1, AFTER),
        ],
      }),
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.sentAtMs).toEqual([0, 20_000, 20_000]);
    expect(result.drafts).toHaveLength(3);
  });

  test("a 429 asking for a long wait mid-Sync keeps the pages already finished", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages({
        [githubAdvisoriesUrl(FIRST_SINCE, AFTER)]: jsonResponse(
          {},
          { status: 429, headers: { "retry-after": "3600" } },
        ),
      }),
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.cursor).toEqual({ updatedSince: FIRST_SINCE, after: AFTER });
  });
});

describe("carrying on from a saved page", () => {
  test("the next Sync asks the same list from the saved page, then moves the cursor on", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: { [githubAdvisoriesUrl(FIRST_SINCE, AFTER)]: pageResponse(page2) },
      cursor: { updatedSince: FIRST_SINCE, after: AFTER },
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.calls).toHaveLength(1);
    expect(result.drafts.map((d) => d.externalId)).toEqual(["GHSA-m9rw-5fq3-x8gv"]);
    expect(result.cursor).toEqual({ updatedSince: "2026-12-05T16:50:12.000Z" });
  });

  test("a saved page GitHub no longer accepts starts the list again", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: twoPages({
        [`${githubAdvisoriesUrl(FIRST_SINCE, "c3RhbGU=")}`]: jsonResponse({}, { status: 422 }),
      }),
      cursor: { updatedSince: FIRST_SINCE, after: "c3RhbGU=" },
      now: NOW,
    });
    expect(result.error).toBeUndefined();
    expect(result.drafts).toHaveLength(3);
    expect(result.cursor).toEqual({ updatedSince: "2026-12-05T16:50:12.000Z" });
  });

  test("a 422 on a fresh list is a plain HTTP error", async () => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: { [githubAdvisoriesUrl(FIRST_SINCE)]: jsonResponse({}, { status: 422 }) },
      now: NOW,
    });
    expect((result.error as SourceFetchError).status).toBe(422);
  });

  test("a cursor with a base64 + survives the round trip", async () => {
    const plus = "Y3Vy+c29y/OnYy==";
    const link = `<https://api.github.com/advisories?per_page=100&after=${plus}>; rel="next"`;
    expect(nextPageCursor(link)).toBe(plus);
    expect(new URL(githubAdvisoriesUrl(FIRST_SINCE, plus)).searchParams.get("after")).toBe(plus);
  });
});

describe("malformed responses fail the Sync without quoting upstream text", () => {
  test.each([
    ["not JSON", new Response("<html>unicorn</html>")],
    ["an object, not a list", jsonResponse({ message: "unicorn" })],
    ["a bad GHSA ID", jsonResponse([{ ...page1[0], ghsa_id: "unicorn" }])],
    ["no updated_at", jsonResponse([{ ...page1[0], updated_at: undefined }])],
    ["an updated_at that is not a time", jsonResponse([{ ...page1[0], updated_at: "unicorn" }])],
  ])("%s", async (_, response) => {
    const result = await syncSourceWithFakes(githubAdvisoriesSource, {
      routes: { [githubAdvisoriesUrl(FIRST_SINCE)]: response },
      now: NOW,
    });
    expect((result.error as SourceFetchError).failure).toBe("invalid-response");
    expect((result.error as Error).message).not.toContain("unicorn");
    expect(result.drafts).toEqual([]);
  });
});
