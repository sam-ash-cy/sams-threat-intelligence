import { expect, test } from "bun:test";
import { escapeXml, renderAtomFeed } from "./render-atom-feed.ts";

const advisory = {
  id: "CVE-2026-1",
  title: `<script>alert("x")</script> & more\u0001`,
  severity: "high" as const,
  cvssScore: 8.1,
  cvssVersion: "3.1" as const,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  exploitedAt: new Date("2026-12-03T00:00:00Z"),
  products: [{ slug: "php", name: "PHP <8.4>", tier: "exact" as const }],
};

const render = (advisories: (typeof advisory)[], datedBy: "exploitedAt" | "publishedAt") =>
  renderAtomFeed({
    siteName: "Threat Intel",
    title: "Feed & title",
    selfUrl: "https://example.test/feeds/exploited.atom",
    pageUrl: "https://example.test/exploited",
    siteUrl: "https://example.test",
    advisories,
    datedBy,
    now: new Date("2026-12-24T00:00:00Z"),
  });

test("escapes every Source text and drops characters XML forbids", () => {
  expect(escapeXml(`<a href="x">'&'</a>\u0000`)).toBe(
    "&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;",
  );
  const xml = render([advisory], "exploitedAt");
  expect(xml).not.toContain("<script>");
  expect(xml).not.toContain("\u0001");
  expect(xml).toContain("CVE-2026-1: &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more");
  expect(xml).toContain(
    "High 8.1. Known to be exploited since 2026-12-03. Affects PHP &lt;8.4&gt;.",
  );
});

test("dates entries and the feed by the chosen date, or now when empty", () => {
  expect(render([advisory], "exploitedAt")).toContain(
    "<updated>2026-12-03T00:00:00.000Z</updated>",
  );
  expect(render([advisory], "publishedAt")).toContain(
    "<updated>2026-12-01T00:00:00.000Z</updated>",
  );
  const empty = render([], "publishedAt");
  expect(empty).toContain("<updated>2026-12-24T00:00:00.000Z</updated>");
  expect(empty).not.toContain("<entry>");
  expect(empty).toContain(
    '<link rel="self" type="application/atom+xml" href="https://example.test/feeds/exploited.atom"/>',
  );
});
