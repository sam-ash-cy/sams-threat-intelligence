import { expect, test } from "bun:test";
import { checkSourceDefinition, type Source, SourceDefinitionError } from "./source.ts";
import { defaultFeedTerms } from "./source-terms.ts";

const base: Source = {
  id: "example",
  route: "aggregator",
  key: "none",
  rateLimit: { requests: 5, perSeconds: 30 },
  allowedHosts: ["api.example.test"],
  attribution: {
    name: "Example",
    homepage: "https://example.test",
    termsUrl: "https://example.test/terms",
  },
  terms: defaultFeedTerms("example.test"),
  async *sync() {
    yield* [];
    return undefined;
  },
};

test("accepts a well-formed Source", () => {
  expect(() => checkSourceDefinition(base)).not.toThrow();
  expect(() =>
    checkSourceDefinition({ ...base, key: "optional", keyPlacement: { header: "apiKey" } }),
  ).not.toThrow();
  expect(() =>
    checkSourceDefinition({ ...base, id: "feed:https://php.net/feed.atom" }),
  ).not.toThrow();
  expect(() =>
    checkSourceDefinition({
      ...base,
      key: "optional",
      keyPlacement: { header: "apiKey" },
      rateLimitWithKey: { requests: 50, perSeconds: 30 },
    }),
  ).not.toThrow();
  expect(() => checkSourceDefinition({ ...base, maxResponseBytes: 1024 })).not.toThrow();
  expect(() => checkSourceDefinition({ ...base, timeoutMs: 120_000 })).not.toThrow();
});

test.each([
  ["an odd ID", { id: "has space" }, /ID/],
  ["a key with nowhere to put it", { key: "required" }, /header/],
  ["a zero rate limit", { rateLimit: { requests: 0, perSeconds: 1 } }, /rate limit/],
  ["a fractional rate limit", { rateLimit: { requests: 1.5, perSeconds: 1 } }, /rate limit/],
  [
    "a with-key limit for a Source with no key",
    { rateLimitWithKey: { requests: 50, perSeconds: 30 } },
    /does not take/,
  ],
  [
    "a zero with-key limit",
    {
      key: "optional",
      keyPlacement: { header: "apiKey" },
      rateLimitWithKey: { requests: 0, perSeconds: 30 },
    },
    /with its key/,
  ],
  ["no hosts", { allowedHosts: [] }, /hosts/],
  ["a URL as a host", { allowedHosts: ["https://api.example.test/"] }, /host name/],
  ["an upper-case host", { allowedHosts: ["API.example.test"] }, /host name/],
  ["a bare word host", { allowedHosts: ["localhost"] }, /host name/],
  ["a too-frequent schedule", { syncIntervalMinutes: 0.5 }, /once a minute/],
  ["a schedule longer than a week", { syncIntervalMinutes: 43_200 }, /once a week/],
  ["a zero response limit", { maxResponseBytes: 0 }, /response size limit/],
  ["a sub-second timeout", { timeoutMs: 10 }, /request timeout/],
  ["a timeout over 10 minutes", { timeoutMs: 3_600_000 }, /request timeout/],
  ["a response limit over 512 MiB", { maxResponseBytes: 2 ** 30 }, /response size limit/],
] as const)("refuses %s", (_, overrides, message) => {
  const source = { ...base, ...overrides } as Source;
  expect(() => checkSourceDefinition(source)).toThrow(SourceDefinitionError);
  expect(() => checkSourceDefinition(source)).toThrow(message);
});
