import { expect, test } from "bun:test";
import { checkSourceDefinition, type Source, SourceDefinitionError } from "./source.ts";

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
});

test.each([
  ["an odd ID", { id: "has space" }, /ID/],
  ["a key with nowhere to put it", { key: "required" }, /header/],
  ["a zero rate limit", { rateLimit: { requests: 0, perSeconds: 1 } }, /rate limit/],
  ["a fractional rate limit", { rateLimit: { requests: 1.5, perSeconds: 1 } }, /rate limit/],
  ["no hosts", { allowedHosts: [] }, /hosts/],
  ["a URL as a host", { allowedHosts: ["https://api.example.test/"] }, /host name/],
  ["an upper-case host", { allowedHosts: ["API.example.test"] }, /host name/],
  ["a bare word host", { allowedHosts: ["localhost"] }, /host name/],
  ["a too-frequent schedule", { syncIntervalMinutes: 0.5 }, /once a minute/],
  ["a schedule longer than a week", { syncIntervalMinutes: 43_200 }, /once a week/],
] as const)("refuses %s", (_, overrides, message) => {
  const source = { ...base, ...overrides } as Source;
  expect(() => checkSourceDefinition(source)).toThrow(SourceDefinitionError);
  expect(() => checkSourceDefinition(source)).toThrow(message);
});
