import { expect, test } from "bun:test";
import { checkSourceDefinition, defaultFeedTerms } from "@sti/core";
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

test("every registered Source records its terms, with https links and a reviewed date (ADR-0043)", () => {
  for (const { id, terms } of registeredSources()) {
    expect(terms, id).toBeDefined();
    expect(terms.homeUrl).toStartWith("https://");
    expect(terms.termsUrl).toStartWith("https://");
    expect(terms.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(terms.attribution.length).toBeGreaterThan(0);
    // Unknown is not permission: an unreviewed Source is never shown in full beyond what is documented.
    if (terms.review === "needs-review") expect(terms.caveats.length).toBeGreaterThan(0);
  }
  expect(
    registeredSources()
      .filter((s) => s.terms.review === "needs-review")
      .map((s) => s.id),
  ).toEqual(["nvd", "wordfence", "cve-list"]);
});

test("a feed Source gets the conservative default terms", () => {
  const terms = defaultFeedTerms("example.test");
  expect(terms).toMatchObject({
    review: "needs-review",
    display: "link-only",
    commercial: "unknown",
  });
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
