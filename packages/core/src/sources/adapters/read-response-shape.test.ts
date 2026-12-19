import { expect, test } from "bun:test";
import { z } from "zod";
import type { SourceResponse } from "../conditional-fetch.ts";
import { SourceFetchError } from "../source-fetch-error.ts";
import { isRateLimitError, readResponseShape } from "./read-response-shape.ts";

const responseWith = (body: unknown): SourceResponse => ({
  status: 200,
  url: "https://api.example.test/v1/items?token=secret",
  headers: new Headers(),
  notModified: false,
  text: () => JSON.stringify(body),
  json: () => body,
  bodyChunks: async function* () {
    yield new TextEncoder().encode(JSON.stringify(body));
  },
  discardBody: async () => {},
});

const schema = z.object({ id: z.string() });

test("returns the parsed body when it has the expected shape", () => {
  expect(readResponseShape(responseWith({ id: "a" }), schema, "an item")).toEqual({ id: "a" });
});

test("fails as invalid-response, naming host and path but not the query or the body", () => {
  const read = () =>
    readResponseShape(responseWith({ id: 42, note: "unicorn" }), schema, "an item");
  expect(read).toThrow(SourceFetchError);
  expect(read).toThrow("Response from api.example.test/v1/items is not an item");
  try {
    read();
  } catch (error) {
    expect((error as SourceFetchError).failure).toBe("invalid-response");
    expect((error as Error).message).not.toMatch(/unicorn|secret|42/);
  }
});

test("recognises a rate-limit failure and nothing else", () => {
  expect(isRateLimitError(new SourceFetchError("rate-limited", "x"))).toBeTrue();
  expect(isRateLimitError(new SourceFetchError("http-status", "x", { status: 403 }))).toBeFalse();
  expect(isRateLimitError(new Error("rate-limited"))).toBeFalse();
});
