import { expect, test } from "bun:test";
import { clientErrorPayload } from "./report-client-errors.ts";

test("sends the error and the path only, cut to the server's limits", () => {
  const error = new TypeError("x".repeat(600));
  const payload = clientErrorPayload("render", error, "/products/nginx");
  expect(payload?.kind).toBe("render");
  expect(payload?.path).toBe("/products/nginx");
  expect(payload?.message.length).toBe(500);
  expect(payload?.message.startsWith("TypeError: ")).toBeTrue();
});

test("skips errors with nothing to act on", () => {
  expect(clientErrorPayload("error", "Script error.", "/")).toBeUndefined();
  expect(clientErrorPayload("unhandled-rejection", "", "/")).toBeUndefined();
  expect(clientErrorPayload("unhandled-rejection", "aborted", "/")?.message).toBe("aborted");
});
