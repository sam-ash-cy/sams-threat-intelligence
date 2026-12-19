import { describe, expect, test } from "bun:test";
import {
  createFakeFetch,
  type FakeRoute,
  fakeResolveHostAddresses,
  jsonResponse,
  neverRespond,
} from "@sti/testing";
import { Secret } from "../config/secret.ts";
import { type ConditionalFetchOptions, createConditionalFetch } from "./conditional-fetch.ts";
import { SourceFetchError } from "./source-fetch-error.ts";
import { createSourceRateLimiter } from "./source-rate-limiter.ts";
import type { SyncClock } from "./sync-clock.ts";

const HOST = "api.example-source.test";
const URL_ = `https://${HOST}/v1/items`;

function setUp(
  routes: Record<string, FakeRoute>,
  overrides: Partial<ConditionalFetchOptions> = {},
) {
  let time = Date.parse("2026-12-19T12:00:00Z");
  const sleeps: number[] = [];
  const clock: SyncClock = {
    now: () => new Date(time),
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
    },
  };
  const { fetch, calls } = createFakeFetch(routes);
  const session = createConditionalFetch({
    allowedHosts: [HOST],
    guard: {
      fetch,
      resolveHostAddresses: fakeResolveHostAddresses(),
      userAgent: "sti-sync/test",
      timeoutMs: 50,
      maxBodyBytes: 10_000,
      maxRedirects: 2,
    },
    limiter: createSourceRateLimiter({ requests: 100, perSeconds: 1 }, clock),
    clock,
    key: null,
    keyPlacement: undefined,
    validators: { etag: null, lastModified: null },
    retry: { maxRetries: 2, baseDelayMs: 100, maxRetryWaitMs: 60_000 },
    ...overrides,
  });
  return { session, calls, sleeps };
}

async function failureOf(promise: Promise<unknown>): Promise<SourceFetchError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SourceFetchError) return error;
    throw error;
  }
  throw new Error("expected the request to fail");
}

describe("createConditionalFetch", () => {
  test("returns text and JSON, and sends JSON bodies as POST", async () => {
    const { session, calls } = setUp({ [`POST ${URL_}`]: jsonResponse({ vulns: [1] }) });
    const response = await session.request.fetch(URL_, { json: { query: "x" } });
    expect(response.json()).toEqual({ vulns: [1] });
    expect(response.text()).toBe('{"vulns":[1]}');
    expect(response.notModified).toBeFalse();
    expect(calls[0]?.headers.get("content-type")).toBe("application/json");
    expect(calls[0]?.body).toBe('{"query":"x"}');
    expect(session.requestCount()).toBe(1);
  });

  test("returns the raw body as bytes, for binary downloads", async () => {
    const zipStart = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff]);
    const { session } = setUp({ [URL_]: new Response(zipStart) });
    const response = await session.request.fetch(URL_);
    expect(response.bytes?.()).toEqual(zipStart);
  });

  test("a body that is not JSON fails as an invalid response", async () => {
    const { session } = setUp({ [URL_]: new Response("<html>") });
    const response = await session.request.fetch(URL_);
    expect(() => response.json()).toThrow(SourceFetchError);
  });

  describe("429 and Retry-After", () => {
    test("waits as long as Retry-After asks, then retries", async () => {
      const { session, calls, sleeps } = setUp({
        [URL_]: [
          new Response("slow down", { status: 429, headers: { "retry-after": "7" } }),
          jsonResponse([]),
        ],
      });
      expect((await session.request.fetch(URL_)).status).toBe(200);
      expect(calls).toHaveLength(2);
      expect(sleeps).toEqual([7_000]);
    });

    test("backs off exponentially when a 429 gives no Retry-After", async () => {
      const busy = () => new Response(null, { status: 429 });
      const { session, sleeps } = setUp({ [URL_]: [busy, busy, jsonResponse([])] });
      await session.request.fetch(URL_);
      expect(sleeps).toEqual([100, 200]);
    });

    test("gives up after the last retry", async () => {
      const { session, calls } = setUp({ [URL_]: new Response(null, { status: 503 }) });
      const error = await failureOf(session.request.fetch(URL_));
      expect(error.failure).toBe("rate-limited");
      expect(error.status).toBe(503);
      expect(calls).toHaveLength(3);
    });

    test("fails at once when Retry-After asks for longer than the cap", async () => {
      const { session, calls, sleeps } = setUp({
        [URL_]: new Response(null, { status: 429, headers: { "retry-after": "3600" } }),
      });
      const error = await failureOf(session.request.fetch(URL_));
      expect(error.failure).toBe("rate-limited");
      expect(error.retryAfterMs).toBe(3_600_000);
      expect(error.message).toContain("3600 s");
      expect(calls).toHaveLength(1);
      expect(sleeps).toEqual([]);
    });
  });

  test("retries 502 and timeouts with backoff, but not 404", async () => {
    const gateway = setUp({ [URL_]: [new Response(null, { status: 502 }), jsonResponse([])] });
    expect((await gateway.session.request.fetch(URL_)).status).toBe(200);
    expect(gateway.sleeps).toEqual([100]);

    const hung = setUp({ [URL_]: neverRespond });
    expect((await failureOf(hung.session.request.fetch(URL_))).failure).toBe("timeout");
    expect(hung.calls).toHaveLength(3);

    const missing = setUp({ [URL_]: new Response(null, { status: 404 }) });
    const error = await failureOf(missing.session.request.fetch(URL_));
    expect(error.failure).toBe("http-status");
    expect(missing.calls).toHaveLength(1);
  });

  test("never retries a refused address", async () => {
    const { session, calls } = setUp(
      {},
      {
        guard: {
          fetch: async () => new Response(),
          resolveHostAddresses: fakeResolveHostAddresses({ [HOST]: ["127.0.0.1"] }),
          userAgent: "x",
          timeoutMs: 50,
          maxBodyBytes: 100,
          maxRedirects: 0,
        },
      },
    );
    expect((await failureOf(session.request.fetch(URL_))).failure).toBe("blocked-address");
    expect(calls).toHaveLength(0);
  });

  test("lets a caller accept other statuses, such as 404 for 'no records'", async () => {
    const { session } = setUp({ [URL_]: new Response("none", { status: 404 }) });
    expect((await session.request.fetch(URL_, { acceptStatuses: [200, 404] })).status).toBe(404);
  });

  describe("conditional requests (ADR-0008)", () => {
    test("sends stored validators and reports 304 as not modified", async () => {
      const { session, calls } = setUp(
        { [URL_]: new Response(null, { status: 304 }) },
        { validators: { etag: '"v1"', lastModified: "Fri, 18 Dec 2026 10:00:00 GMT" } },
      );
      const response = await session.request.fetch(URL_, { conditional: true });
      expect(response.notModified).toBeTrue();
      expect(calls[0]?.headers.get("if-none-match")).toBe('"v1"');
      expect(calls[0]?.headers.get("if-modified-since")).toBe("Fri, 18 Dec 2026 10:00:00 GMT");
      expect(session.validators()).toEqual({
        etag: '"v1"',
        lastModified: "Fri, 18 Dec 2026 10:00:00 GMT",
      });
    });

    test("keeps the new validators from a changed response", async () => {
      const { session } = setUp({
        [URL_]: jsonResponse([], { headers: { etag: '"v2"', "last-modified": "Sat" } }),
      });
      await session.request.fetch(URL_, { conditional: true });
      expect(session.validators()).toEqual({ etag: '"v2"', lastModified: "Sat" });
    });

    test("skipStoredValidators asks for the full body but keeps its new validators", async () => {
      const { session, calls } = setUp(
        { [URL_]: jsonResponse([], { headers: { etag: '"v2"' } }) },
        { validators: { etag: '"v1"', lastModified: "Fri" } },
      );
      await session.request.fetch(URL_, { conditional: true, skipStoredValidators: true });
      expect(calls[0]?.headers.get("if-none-match")).toBeNull();
      expect(calls[0]?.headers.get("if-modified-since")).toBeNull();
      expect(session.validators()).toEqual({ etag: '"v2"', lastModified: null });
    });

    test("an ordinary request neither sends nor changes validators", async () => {
      const { session, calls } = setUp(
        { [URL_]: jsonResponse([], { headers: { etag: '"other"' } }) },
        { validators: { etag: '"v1"', lastModified: null } },
      );
      await session.request.fetch(URL_);
      expect(calls[0]?.headers.get("if-none-match")).toBeNull();
      expect(session.validators().etag).toBe('"v1"');
    });

    test("a 304 to an ordinary request is an error", async () => {
      const { session } = setUp({ [URL_]: new Response(null, { status: 304 }) });
      expect((await failureOf(session.request.fetch(URL_))).failure).toBe("http-status");
    });
  });

  describe("API keys (ADR-0010)", () => {
    const key = new Secret("live-key-123");

    test("adds the key in the Source's header, with its scheme", async () => {
      const { session, calls } = setUp(
        { [URL_]: jsonResponse([]) },
        { key, keyPlacement: { header: "Authorization", scheme: "Bearer" } },
      );
      await session.request.fetch(URL_);
      expect(calls[0]?.headers.get("authorization")).toBe("Bearer live-key-123");
    });

    test("sends no key header when there is no key", async () => {
      const { session, calls } = setUp(
        { [URL_]: jsonResponse([]) },
        { keyPlacement: { header: "apiKey" } },
      );
      await session.request.fetch(URL_);
      expect(calls[0]?.headers.get("apikey")).toBeNull();
    });

    test("the key never appears in an error", async () => {
      const { session } = setUp(
        { [URL_]: new Response("forbidden live-key-123", { status: 403 }) },
        { key, keyPlacement: { header: "apiKey" } },
      );
      const error = await failureOf(session.request.fetch(URL_));
      expect(error.message).not.toContain("live-key-123");
      expect(JSON.stringify(error)).not.toContain("live-key-123");
    });
  });

  test("waits for the rate limit before each request", async () => {
    let time = 0;
    const sleeps: number[] = [];
    const clock: SyncClock = {
      now: () => new Date(time),
      sleep: async (ms) => {
        sleeps.push(ms);
        time += ms;
      },
    };
    const { session } = setUp(
      { [URL_]: jsonResponse([]) },
      { clock, limiter: createSourceRateLimiter({ requests: 1, perSeconds: 6 }, clock) },
    );
    await session.request.fetch(URL_);
    await session.request.fetch(URL_);
    expect(sleeps).toEqual([6_000]);
  });
});

describe("createConditionalFetch with stream", () => {
  const read = async (chunks: AsyncIterable<Uint8Array>) => {
    let text = "";
    const decoder = new TextDecoder();
    for await (const chunk of chunks) text += decoder.decode(chunk, { stream: true });
    return text;
  };

  test("a streamed body is read with bodyChunks(), not text() or json()", async () => {
    const { session } = setUp({
      [URL_]: () => new Response('{"a":1}', { headers: { etag: '"v1"' } }),
    });
    const response = await session.request.fetch(URL_, { stream: true, conditional: true });
    expect(() => response.text()).toThrow("bodyChunks");
    expect(() => response.json()).toThrow("bodyChunks");
    expect(await read(response.bodyChunks())).toBe('{"a":1}');
    // The validators are kept as soon as the answer is accepted.
    expect(session.validators().etag).toBe('"v1"');
    await response.discardBody();
  });

  test("an ordinary body is one chunk, and discardBody() is harmless", async () => {
    const { session } = setUp({ [URL_]: new Response("hello") });
    const response = await session.request.fetch(URL_);
    await response.discardBody();
    expect(await read(response.bodyChunks())).toBe("hello");
  });

  test("a 2xx that is not accepted is cancelled before failing", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(1));
      },
      cancel() {
        cancelled = true;
      },
    });
    const { session } = setUp({ [URL_]: () => new Response(body, { status: 200 }) });
    const error = await failureOf(
      session.request.fetch(URL_, { stream: true, acceptStatuses: [304] }),
    );
    expect(error.failure).toBe("http-status");
    expect(cancelled).toBeTrue();
  });
});
