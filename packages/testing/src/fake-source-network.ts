import type { FetchFunction, ResolveHostAddresses } from "@sti/core";

/**
 * Fakes for the Source fetch layer (ADR-0013, ADR-0021). Real network is
 * blocked in tests, so the runner and adapters get a fake `fetch` that answers
 * from recorded responses, and a fake DNS resolver.
 */

/** One request the fake fetch received. */
export interface FakeFetchCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: string | undefined;
  readonly signal: AbortSignal | undefined;
}

export type FakeRoute =
  | Response
  | ((call: FakeFetchCall) => Response | Promise<Response>)
  /** Answers each request with the next item; the last one repeats. */
  | ReadonlyArray<Response | ((call: FakeFetchCall) => Response | Promise<Response>)>;

export class UnexpectedFakeRequestError extends Error {
  constructor(key: string) {
    super(`The fake fetch has no response for ${key}`);
    this.name = "UnexpectedFakeRequestError";
  }
}

/**
 * A fetch that answers from `routes`, keyed by "METHOD url" or just "url" (any
 * method). A request with no route fails loudly. Responses are cloned, so one
 * recorded response can answer many times.
 */
export function createFakeFetch(routes: Readonly<Record<string, FakeRoute>>): {
  fetch: FetchFunction;
  calls: FakeFetchCall[];
} {
  const calls: FakeFetchCall[] = [];
  const served = new Map<string, number>();
  const fetch: FetchFunction = async (url, init) => {
    const method = init.method ?? "GET";
    const call: FakeFetchCall = {
      url,
      method,
      headers: new Headers(init.headers),
      body: typeof init.body === "string" ? init.body : undefined,
      signal: init.signal ?? undefined,
    };
    calls.push(call);
    const key = `${method} ${url}` in routes ? `${method} ${url}` : url;
    const route = routes[key];
    if (route === undefined) throw new UnexpectedFakeRequestError(`${method} ${url}`);
    let answer: Exclude<FakeRoute, ReadonlyArray<unknown>>;
    if (Array.isArray(route)) {
      const index = served.get(key) ?? 0;
      served.set(key, index + 1);
      answer = route[Math.min(index, route.length - 1)];
    } else {
      answer = route as Exclude<FakeRoute, ReadonlyArray<unknown>>;
    }
    return typeof answer === "function" ? answer(call) : (answer.clone() as Response);
  };
  return { fetch, calls };
}

/** A JSON response, as a recorded Source would send it. */
export function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { ...init, headers });
}

/** A response that never arrives until the request is aborted, to test timeouts. */
export function neverRespond(call: FakeFetchCall): Promise<Response> {
  return new Promise((_, reject) => {
    call.signal?.addEventListener("abort", () => reject(call.signal?.reason));
  });
}

/** A public address the fake resolver hands out; nothing ever connects to it. */
export const PUBLIC_TEST_ADDRESS = "93.184.215.14";

/**
 * A DNS resolver from a table. Hosts not in the table resolve to a public
 * address, so tests only list the hosts they are about.
 */
export function fakeResolveHostAddresses(
  table: Readonly<Record<string, readonly string[]>> = {},
): ResolveHostAddresses & { lookups: string[] } {
  const lookups: string[] = [];
  const resolve = async (hostname: string) => {
    lookups.push(hostname);
    return table[hostname] ?? [PUBLIC_TEST_ADDRESS];
  };
  return Object.assign(resolve, { lookups });
}
