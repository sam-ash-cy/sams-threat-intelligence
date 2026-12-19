import { describe, expect, test } from "bun:test";
import {
  createFakeFetch,
  type FakeRoute,
  fakeResolveHostAddresses,
  neverRespond,
} from "@sti/testing";
import { fetchWithSsrfGuard, type SsrfGuardOptions } from "./fetch-with-ssrf-guard.ts";
import { SourceFetchError } from "./source-fetch-error.ts";

const HOST = "api.example-source.test";
const URL_ = `https://${HOST}/v1/items`;

function guard(
  routes: Record<string, FakeRoute>,
  overrides: Partial<SsrfGuardOptions> = {},
): { options: SsrfGuardOptions; calls: ReturnType<typeof createFakeFetch>["calls"] } {
  const { fetch, calls } = createFakeFetch(routes);
  return {
    calls,
    options: {
      fetch,
      resolveHostAddresses: fakeResolveHostAddresses(),
      allowedHosts: [HOST, "cdn.example-source.test"],
      userAgent: "sti-sync/test",
      timeoutMs: 1_000,
      maxBodyBytes: 1_024,
      maxRedirects: 3,
      ...overrides,
    },
  };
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

const redirectTo = (location: string, status = 302) =>
  new Response(null, { status, headers: { location } });

describe("fetchWithSsrfGuard", () => {
  test("fetches an allowed public URL and sends our User-Agent only", async () => {
    const { options, calls } = guard({ [URL_]: new Response("hello") });
    const response = await fetchWithSsrfGuard(
      URL_,
      { headers: { accept: "text/plain", "User-Agent": "spoofed", host: "evil.test" } },
      options,
    );
    expect(response.status).toBe(200);
    expect(new TextDecoder().decode(response.body)).toBe("hello");
    expect(calls[0]?.headers.get("user-agent")).toBe("sti-sync/test");
    expect(calls[0]?.headers.get("host")).toBeNull();
    expect(calls[0]?.headers.get("accept")).toBe("text/plain");
  });

  test.each([
    ["http://api.example-source.test/v1", "blocked-url"],
    ["https://127.0.0.1/v1", "blocked-url"],
    ["https://localhost/v1", "blocked-url"],
    ["https://api.example-source.test:8443/v1", "blocked-url"],
    ["https://other.example.test/v1", "host-not-allowed"],
  ] as const)("refuses %s before sending anything (%s)", async (url, failure) => {
    const { options, calls } = guard({});
    expect((await failureOf(fetchWithSsrfGuard(url, {}, options))).failure).toBe(failure);
    expect(calls).toHaveLength(0);
  });

  test.each([
    [["10.0.0.5"]],
    [["169.254.169.254"]],
    [["::1"]],
    [["93.184.215.14", "192.168.0.1"]], // one private address among public ones is enough
  ])("refuses a host that resolves to %p", async (addresses) => {
    const { options, calls } = guard(
      {},
      { resolveHostAddresses: fakeResolveHostAddresses({ [HOST]: addresses }) },
    );
    const error = await failureOf(fetchWithSsrfGuard(URL_, {}, options));
    expect(error.failure).toBe("blocked-address");
    expect(calls).toHaveLength(0);
  });

  test("fails when DNS has no answer or errors", async () => {
    const empty = guard({}, { resolveHostAddresses: fakeResolveHostAddresses({ [HOST]: [] }) });
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, empty.options))).failure).toBe("dns");
    const broken = guard(
      {},
      {
        resolveHostAddresses: async () => {
          throw new Error("ENOTFOUND");
        },
      },
    );
    const error = await failureOf(fetchWithSsrfGuard(URL_, {}, broken.options));
    expect(error.failure).toBe("dns");
    expect(error.retryable).toBeTrue();
  });

  test("follows an allowed redirect and re-checks it", async () => {
    const dns = fakeResolveHostAddresses();
    const { options } = guard(
      {
        [URL_]: redirectTo("https://cdn.example-source.test/file.json"),
        "https://cdn.example-source.test/file.json": new Response("[]"),
      },
      { resolveHostAddresses: dns },
    );
    const response = await fetchWithSsrfGuard(URL_, {}, options);
    expect(response.url).toBe("https://cdn.example-source.test/file.json");
    expect(dns.lookups).toEqual([HOST, "cdn.example-source.test"]);
  });

  test("refuses a redirect to a host that resolves to a private address", async () => {
    const { options, calls } = guard(
      {
        [URL_]: redirectTo("https://cdn.example-source.test/internal"),
        "https://cdn.example-source.test/internal": new Response("secret"),
      },
      {
        resolveHostAddresses: fakeResolveHostAddresses({
          "cdn.example-source.test": ["169.254.169.254"],
        }),
      },
    );
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe(
      "blocked-address",
    );
    expect(calls).toHaveLength(1);
  });

  test.each([
    ["https://10.0.0.1/admin", "blocked-url"],
    ["http://api.example-source.test/plain", "blocked-url"],
    ["https://attacker.test/", "host-not-allowed"],
  ] as const)("refuses a redirect to %s", async (location, failure) => {
    const { options, calls } = guard({ [URL_]: redirectTo(location, 301) });
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe(failure);
    expect(calls).toHaveLength(1);
  });

  test("stops after too many redirects", async () => {
    const { options, calls } = guard({ [URL_]: redirectTo(URL_, 307) });
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe(
      "too-many-redirects",
    );
    expect(calls).toHaveLength(4);
  });

  test("drops sensitive headers when a redirect changes host, keeps them on the same host", async () => {
    const { options, calls } = guard({
      [URL_]: redirectTo(`https://${HOST}/v2/items`, 308),
      [`https://${HOST}/v2/items`]: redirectTo("https://cdn.example-source.test/x", 308),
      "https://cdn.example-source.test/x": new Response("ok"),
    });
    await fetchWithSsrfGuard(
      URL_,
      { method: "POST", body: "{}", headers: { apikey: "k" }, sensitiveHeaders: ["apiKey"] },
      options,
    );
    expect(calls.map((c) => c.headers.get("apikey"))).toEqual(["k", "k", null]);
    expect(calls.map((c) => c.method)).toEqual(["POST", "POST", "POST"]);
  });

  test("a 303, or a 302 after a POST, continues as GET without the body", async () => {
    const { options, calls } = guard({
      [URL_]: redirectTo(`https://${HOST}/result`, 302),
      [`https://${HOST}/result`]: new Response("ok"),
    });
    await fetchWithSsrfGuard(URL_, { method: "POST", body: "{}" }, options);
    expect(calls[1]?.method).toBe("GET");
    expect(calls[1]?.body).toBeUndefined();
  });

  test("returns a redirect status that has no Location as a normal response", async () => {
    const { options } = guard({ [URL_]: new Response(null, { status: 304 }) });
    expect((await fetchWithSsrfGuard(URL_, {}, options)).status).toBe(304);
  });

  test("refuses a body that says it is too large, before reading it", async () => {
    const { options } = guard({
      [URL_]: new Response("x", { headers: { "content-length": "999999" } }),
    });
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe("too-large");
  });

  test("cuts off a streamed body as soon as it passes the limit", async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(512));
      },
    });
    const { options } = guard({ [URL_]: () => new Response(endless) });
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe("too-large");
    expect(pulled).toBeLessThan(10);
  });

  test("accepts a body exactly at the limit", async () => {
    const { options } = guard({ [URL_]: new Response(new Uint8Array(1_024)) });
    expect((await fetchWithSsrfGuard(URL_, {}, options)).body.byteLength).toBe(1_024);
  });

  test("times out when the server never answers", async () => {
    const { options } = guard({ [URL_]: neverRespond }, { timeoutMs: 20 });
    const error = await failureOf(fetchWithSsrfGuard(URL_, {}, options));
    expect(error.failure).toBe("timeout");
    expect(error.retryable).toBeTrue();
  });

  test("times out when a fetch ignores the abort signal", async () => {
    const { options } = guard({ [URL_]: () => new Promise<Response>(() => {}) }, { timeoutMs: 20 });
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe("timeout");
  });

  test("times out when DNS hangs", async () => {
    const { options } = guard(
      {},
      { resolveHostAddresses: () => new Promise(() => {}), timeoutMs: 20 },
    );
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe("timeout");
  });

  test("times out when the body trickles in too slowly", async () => {
    const slow = new ReadableStream<Uint8Array>({
      async pull(controller) {
        await Bun.sleep(5);
        controller.enqueue(new Uint8Array(1));
      },
    });
    const { options } = guard({ [URL_]: () => new Response(slow) }, { timeoutMs: 30 });
    expect((await failureOf(fetchWithSsrfGuard(URL_, {}, options))).failure).toBe("timeout");
  });

  test("reports a connection failure without the URL's query string", async () => {
    const { options } = guard({
      [`${URL_}?token=abc`]: () => {
        throw new TypeError("connect ECONNREFUSED");
      },
    });
    const error = await failureOf(fetchWithSsrfGuard(`${URL_}?token=abc`, {}, options));
    expect(error.failure).toBe("network");
    expect(error.message).toContain(`${HOST}/v1/items`);
    expect(error.message).not.toContain("token");
  });

  test("a connection that drops mid-body fails as a retryable network error", async () => {
    const dropping = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(10));
        controller.error(new TypeError("socket hang up"));
      },
    });
    const { options } = guard({ [URL_]: () => new Response(dropping) });
    const error = await failureOf(fetchWithSsrfGuard(URL_, {}, options));
    expect(error.failure).toBe("network");
    expect(error.retryable).toBeTrue();
  });

  test("an empty body reads as no bytes", async () => {
    const { options } = guard({ [URL_]: new Response(null, { status: 204 }) });
    expect((await fetchWithSsrfGuard(URL_, {}, options)).body.byteLength).toBe(0);
  });
});
