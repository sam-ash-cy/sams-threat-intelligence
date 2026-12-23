import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { fireEvent, waitFor, within } from "@testing-library/react";
import {
  aBulletin,
  advisoryListWire,
  anAdvisorySummary,
  bulletinListWire,
  categoriesWire,
  sourcesWire,
  statsWire,
} from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const api = {
  "/api/advisories": advisoryListWire([
    anAdvisorySummary(),
    anAdvisorySummary({
      id: "CVE-2026-00002",
      title: "Example Plugin ≤ 2.3.1 – Unauthenticated SQL injection",
      severity: "high",
      cvssScore: 8.1,
      exploitedAt: new Date("2026-12-15T00:00:00Z"),
      products: [
        { slug: "a", name: "A", tier: "exact" },
        { slug: "b", name: "B", tier: "exact" },
        { slug: "c", name: "C", tier: "name" },
        { slug: "d", name: "D", tier: "name" },
      ],
    }),
  ]),
  "/api/bulletins": bulletinListWire([aBulletin()]),
  "/api/categories": categoriesWire([{ slug: "cms", name: "CMS", productCount: 2 }]),
  "/api/sources": sourcesWire(),
  "/api/stats": statsWire(),
};

describe("Latest", () => {
  test("stat tiles show the last 7 days, the change and a 12-week sparkline", async () => {
    const app = renderAppAt("/", api);
    const tiles = await app.findByRole("region", { name: "Last 7 days" });
    await within(tiles).findByText("+3 vs the 7 days before");
    expect(within(tiles).getAllByText("Same as the 7 days before")).toHaveLength(2);
    const spark = within(tiles).getByRole("img", { name: /^New Advisories per week/ });
    expect(spark.getAttribute("aria-label")).toEndWith("0, 0, 2, 5");
    expect(spark.querySelector("rect:last-of-type title")?.textContent).toBe("Dec 13 – Dec 19: 5");
    expect(app.requests).toContain("/api/stats");
  });

  test("stat tiles hide when /api/stats fails, and the list still shows", async () => {
    const app = renderAppAt("/", { ...api, "/api/stats": new Response("", { status: 500 }) });
    await app.findByText("CVE-2026-00001");
    await waitFor(() => expect(app.queryByRole("region", { name: "Last 7 days" })).toBeNull());
  });

  test("shows each Advisory as one row link, in the fixed order", async () => {
    const app = renderAppAt("/", api);
    const row = (await app.findByText("CVE-2026-00002")).closest("a");
    expect(row?.getAttribute("href")).toBe("/advisories/CVE-2026-00002");
    const text = row?.textContent ?? "";
    expect(text).toContain("High8.1");
    expect(text.indexOf("High")).toBeLessThan(text.indexOf("CVE-2026-00002"));
    expect(text.indexOf("SQL injection")).toBeLessThan(text.indexOf("Exploited"));
    // At most two Product chips, then "+N".
    expect(text).toContain("AB+2");
    expect(within(row as HTMLElement).queryByText("C")).toBeNull();
  });

  test("a severity filter goes into the URL and the API query", async () => {
    const app = renderAppAt("/", api);
    fireEvent.click(await app.findByLabelText("Critical"));
    await waitFor(() => expect(app.router.state.location.search).toEqual({ severity: "critical" }));
    await waitFor(() => expect(app.requests).toContain("/api/advisories?severity=critical"));
  });

  test("filters from a shared URL are applied, and junk values are dropped", async () => {
    const app = renderAppAt(
      "/?exploited=true&published=7d&severity=high&category=Not%20A%20Slug",
      api,
    );
    await app.findByText("CVE-2026-00001");
    const request = app.requests.find((r) => r.startsWith("/api/advisories")) ?? "";
    expect(request).toContain("severity=high");
    expect(request).toContain("exploited=true");
    expect(request).toContain("publishedFrom=");
    expect(request).not.toContain("category");
    expect((app.getByLabelText("Exploited only") as HTMLInputElement).checked).toBe(true);
  });

  test("says why the list is empty", async () => {
    const app = renderAppAt("/", { ...api, "/api/advisories": advisoryListWire([]) });
    expect(await app.findByText(/No Advisories match these filters/)).toBeTruthy();
  });

  test("a failed request shows an error with a retry, not a blank page", async () => {
    const app = renderAppAt("/", { ...api, "/api/advisories": { not: "the contract" } });
    expect(await app.findByRole("alert")).toBeTruthy();
    expect(app.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  test("a 429 says to slow down, calmly, and leaves the retry to the reader", async () => {
    const tooMany = Response.json(
      { error: { code: "rate-limited", message: "Too many requests." } },
      { status: 429, headers: { "retry-after": "30" } },
    );
    const app = renderAppAt("/", { ...api, "/api/advisories": tooMany });
    expect(await app.findByText("Too many requests, try again in 30 seconds.")).toBeTruthy();
    expect(app.queryByText(/Could not load/)).toBeNull();
    expect(app.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  test("the footer does not claim 'Not synced yet' when /api/sources fails", async () => {
    const app = renderAppAt("/", { ...api, "/api/sources": { not: "the contract" } });
    await app.findByText("CVE-2026-00002");
    expect(app.queryByText(/Not synced yet/)).toBeNull();
    expect(app.getByText("Sources and terms")).toBeTruthy();
  });

  test("loads the next page with the cursor", async () => {
    const app = renderAppAt("/", {
      ...api,
      "/api/advisories": advisoryListWire([anAdvisorySummary()], "abc"),
    });
    fireEvent.click(await app.findByRole("button", { name: "Show more" }));
    await waitFor(() => expect(app.requests).toContain("/api/advisories?cursor=abc"));
  });

  test("j and k move focus through the rows", async () => {
    const app = renderAppAt("/", api);
    await app.findByText("CVE-2026-00002");
    const rows = document.querySelectorAll("[data-row]");
    fireEvent.keyDown(document.body, { key: "j" });
    expect(document.activeElement).toBe(rows[0] as Element);
    fireEvent.keyDown(document.activeElement as Element, { key: "j" });
    expect(document.activeElement).toBe(rows[1] as Element);
    fireEvent.keyDown(document.activeElement as Element, { key: "k" });
    expect(document.activeElement).toBe(rows[0] as Element);
  });

  test("the footer says when data was last synced and carries the NVD notice", async () => {
    const app = renderAppAt("/", api);
    expect(await app.findByText(/Last synced/)).toBeTruthy();
    expect(app.getAllByText(/not endorsed or certified by the NVD/).length).toBeGreaterThan(0);
  });
});
