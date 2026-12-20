import { expect, test } from "bun:test";
import { checkSourceDefinition } from "@sti/core";
import { registeredSources } from "./registered-sources.ts";
import { SOURCE_KEY_VARIABLES } from "./source-keys-from-env.ts";

test("every registered Source is well formed, with a unique ID and attribution", () => {
  const sources = registeredSources();
  for (const source of sources) {
    expect(() => checkSourceDefinition(source)).not.toThrow();
    expect(source.attribution.termsUrl).toStartWith("https://");
  }
  expect(new Set(sources.map((s) => s.id)).size).toBe(sources.length);
});

test("registers NVD, GitHub Advisories and CISA KEV, each with a key variable if it takes one", () => {
  const ids = registeredSources().map((s) => s.id);
  expect(ids).toEqual(expect.arrayContaining(["nvd", "github-advisories", "cisa-kev"]));
  for (const source of registeredSources()) {
    if (source.key === "none") continue;
    expect(Object.keys(SOURCE_KEY_VARIABLES)).toContain(source.id);
  }
});

test("each record link is on the Source's own site, with the ID encoded", () => {
  for (const source of registeredSources()) {
    const url = source.attribution.recordUrl?.("A B/C");
    if (url === undefined) continue;
    expect(new URL(url).host).toBe(new URL(source.attribution.homepage).host);
    expect(url).toEndWith("A%20B%2FC");
  }
});
