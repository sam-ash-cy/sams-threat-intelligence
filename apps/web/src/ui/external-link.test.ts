import { expect, test } from "bun:test";
import { isWebUrl } from "./external-link.tsx";

test("only http and https URLs become links", () => {
  expect(isWebUrl("https://nvd.nist.gov/")).toBe(true);
  expect(isWebUrl("http://example.com/x")).toBe(true);
  for (const url of ["javascript:alert(1)", "data:text/html,x", "", "not a url", "//example.com"]) {
    expect(isWebUrl(url)).toBe(false);
  }
});
