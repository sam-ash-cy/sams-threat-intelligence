import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { ApiRequestError, shouldRetry } from "./read-api.ts";

keepDomForThisFile();

test("never retries a 4xx on its own; other failures retry up to 3 times", () => {
  expect(shouldRetry(0, new ApiRequestError(429, "rate-limited"))).toBe(false);
  expect(shouldRetry(0, new ApiRequestError(404, "not-found"))).toBe(false);
  expect(shouldRetry(0, new ApiRequestError(400, "invalid-request"))).toBe(false);
  expect(shouldRetry(0, new ApiRequestError(500, "internal-error"))).toBe(true);
  expect(shouldRetry(2, new Error("network"))).toBe(true);
  expect(shouldRetry(3, new Error("network"))).toBe(false);
});
