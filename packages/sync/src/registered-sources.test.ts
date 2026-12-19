import { expect, test } from "bun:test";
import { checkSourceDefinition } from "@sti/core";
import { registeredSources } from "./registered-sources.ts";

test("every registered Source is well formed, with a unique ID and attribution", () => {
  const sources = registeredSources();
  for (const source of sources) {
    expect(() => checkSourceDefinition(source)).not.toThrow();
    expect(source.attribution.termsUrl).toStartWith("https://");
  }
  expect(new Set(sources.map((s) => s.id)).size).toBe(sources.length);
});
