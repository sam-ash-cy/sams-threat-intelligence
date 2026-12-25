import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { fireEvent, waitFor, within } from "@testing-library/react";
import { follow, unfollow } from "../following/following-store.ts";
import {
  aBulletin,
  advisoryListWire,
  anAdvisorySummary,
  bulletinListWire,
  categoriesWire,
  fixFirstWire,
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
      bulletinCount: 3,
      products: [
        { slug: "a", name: "A", tier: "exact" },
        { slug: "b", name: "B", tier: "exact" },
        { slug: "c", name: "C", tier: "name" },
        { slug: "d", name: "D", tier: "name" },
      ],
    }),
  ]),
  "/api/bulletins": bulletinListWire([aBulletin()]),
  "/api/bulletins?breaking=true&limit=5": bulletinListWire([]),
  "/api/categories": categoriesWire([
    { slug: "cms", name: "CMS", productCount: 2, featured: true },
    { slug: "languages", name: "Languages", productCount: 1 },
  ]),
  "/api/fix-first": fixFirstWire(),
  "/api/sources": sourcesWire(),
  "/api/stats": statsWire(),
};

describe("Latest", () => {
  test("says what the site is, then search, the list, and what to fix first under it", async () => {
    const app = renderAppAt("/", api);
    expect(
      await app.findByRole("heading", {
        level: 1,
        name: "Know what’s exploited in the software you run.",
      }),
    ).toBeTruthy();
    expect(app.getByText("Security advisories for the software you run")).toBeTruthy();
    // The key actions sit in the hero.
    expect(app.getByRole("link", { name: "Fix this first" }).getAttribute("href")).toBe(
      "/fix-first",
    );
    expect(app.getByRole("link", { name: "Exploited now" }).getAttribute("href")).toBe(
      "/exploited",
    );
    const featured = await app.findByRole("list", { name: "Featured categories" });
    expect(within(featured).getAllByRole("link")).toHaveLength(1);
    expect(app.getByRole("searchbox", { name: "Search everything" })).toBeTruthy();
    expect(await app.findByRole("list", { name: "Fix this first" })).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?catalog=true&limit=5");
    // The list comes before Fix this first in the page.
    const row = await app.findByText("CVE-2026-00002");
    const fixFirst = app.getByRole("heading", { name: "Fix this first" });
    expect(row.compareDocumentPosition(fixFirst) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(app.queryByRole("region", { name: "Last 7 days" })).toBeNull();
  });

  test("this week is one sentence, each number a link to its list", async () => {
    const app = renderAppAt("/", api);
    const line = (await app.findByText(/In the last 7 days/)).closest("p") as HTMLElement;
    expect(line.textContent).toBe(
      "In the last 7 days: 5 new advisories, 1 critical and 0 newly known to be exploited.",
    );
    // The exploited count opens the exact set it counts; the opening words open This week.
    const exploited = within(line).getByRole("link", { name: "0 newly known to be exploited" });
    expect(exploited.getAttribute("href")).toBe("/exploited?added=7d");
    const week = within(line).getByRole("link", { name: "In the last 7 days" });
    expect(week.getAttribute("href")).toBe("/this-week");
    const critical = within(line).getByRole("link", { name: "1 critical" });
    expect(critical.getAttribute("href")).toBe("/?published=7d&severity=critical");
  });

  test("a Breaking strip shows official and vendor items, labelled, only when there are some", async () => {
    const quiet = renderAppAt("/", api);
    await quiet.findByRole("list", { name: "Fix this first" });
    expect(quiet.queryByRole("heading", { name: /Official and vendor news/ })).toBeNull();
    quiet.unmount();

    const app = renderAppAt("/", {
      ...api,
      "/api/bulletins?breaking=true&limit=5": bulletinListWire([
        aBulletin({
          title: "CISA adds a KEV entry",
          product: null,
          source: { id: "feed:www.cisa.gov/news.xml", name: "CISA", publisherKind: "official" },
        }),
      ]),
    });
    const strip = (
      await app.findByRole("heading", { name: "Official and vendor news, last 24 hours" })
    ).closest("section");
    expect(within(strip as HTMLElement).getByText("CISA adds a KEV entry")).toBeTruthy();
    expect(within(strip as HTMLElement).getByText("Official")).toBeTruthy();
  });

  test("Fix this first is over what the Visitor Follows, when they Follow something", async () => {
    follow("products", "php");
    try {
      const app = renderAppAt("/", api);
      await app.findByText("Across what you follow.");
      await waitFor(() => expect(app.requests).toContain("/api/fix-first?product=php&limit=5"));
    } finally {
      unfollow("products", "php");
    }
  });

  test("Fix this first asks about at most 200 followed Products", async () => {
    const slugs = Array.from({ length: 201 }, (_, i) => `p${i + 100}`);
    for (const slug of slugs) follow("products", slug);
    try {
      const app = renderAppAt("/", api);
      await app.findByText(/the first 200 products you follow/);
      const request = app.requests.find((r) => r.startsWith("/api/fix-first")) ?? "";
      expect(new URL(request, "http://x").searchParams.get("product")?.split(",")).toHaveLength(
        200,
      );
    } finally {
      for (const slug of slugs) unfollow("products", slug);
    }
  });

  test("the search box opens the search page", async () => {
    const app = renderAppAt("/", api);
    const box = await app.findByRole("searchbox", { name: "Search everything" });
    fireEvent.change(box, { target: { value: "php" } });
    fireEvent.submit(box.closest("form") as HTMLFormElement);
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/search"));
    expect(app.router.state.location.search).toEqual({ q: "php" });
  });

  test("a search shows its results without the overview above them", async () => {
    const app = renderAppAt("/?q=php", api);
    await app.findByText("CVE-2026-00001");
    expect(app.queryByRole("heading", { name: "Fix this first" })).toBeNull();
    expect(app.getByRole("searchbox", { name: "Search everything" })).toBeTruthy();
  });

  test("Following's hero counts this week's new Advisories against the week before", async () => {
    follow("products", "php");
    const app = renderAppAt("/following", api);
    const tile = await app.findByRole("link", { name: /^New this week/ });
    await waitFor(() => expect(tile.textContent).toContain("+3 vs the 7 days before"));
    expect(tile.getAttribute("href")).toBe("/following?published=7d");
    expect(app.requests.some((r) => r.startsWith("/api/stats"))).toBe(true);
    unfollow("products", "php");
  });

  test("Following's list still loads when /api/stats fails", async () => {
    follow("products", "php");
    const app = renderAppAt("/following", {
      ...api,
      "/api/stats": new Response("", { status: 500 }),
    });
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.getByRole("link", { name: /^New this week/ }).textContent).toContain("–");
    unfollow("products", "php");
  });

  test("names what is missing when only some requests fail", async () => {
    const app = renderAppAt("/", { ...api, "/api/bulletins": new Response("", { status: 500 }) });
    expect(await app.findByText("Some of this page did not load: News.")).toBeTruthy();
  });

  test("the hero's tiles count this week, each a link to its list, and the current Sources", async () => {
    const app = renderAppAt("/", api);
    const critical = await app.findByRole("link", { name: /^Critical \d+/ });
    expect(critical.getAttribute("href")).toBe("/?published=7d&severity=critical");
    const sources = await app.findByRole("link", { name: /^Data sources up to date \d+ \/ \d+/ });
    expect(sources.getAttribute("href")).toBe("/status");
  });

  test("a Source with no key set is not counted as behind", async () => {
    const app = renderAppAt("/", {
      ...api,
      "/api/sources": sourcesWire([
        {},
        { id: "wordfence", status: "needs-key", lastSuccessAt: null, lastAttemptAt: null },
      ]),
    });
    expect(await app.findByRole("link", { name: /^Data sources up to date 1 \/ 1/ })).toBeTruthy();
  });

  test("the latest news sits under the list, with a link to all of it", async () => {
    const app = renderAppAt("/?severity=high", api);
    const news = await app.findByRole("region", { name: "Latest news" });
    expect(await within(news).findByText("PHP 8.5.1 released")).toBeTruthy();
    expect(within(news).getByRole("link", { name: "All news" }).getAttribute("href")).toBe("/news");
    const row = await app.findByText("CVE-2026-00002");
    expect(row.compareDocumentPosition(news) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // A table, with the advisory table's column names.
    for (const column of ["Type", "Source", "Published"])
      expect(within(news).getByText(column)).toBeTruthy();
  });

  test("Browse by category sits over the advisory list, not at the foot of the page", async () => {
    const app = renderAppAt("/", api);
    const browse = await app.findByRole("heading", { name: "Browse by category" });
    const row = await app.findByText("CVE-2026-00002");
    expect(browse.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(app.getByRole("link", { name: "All categories" }).getAttribute("href")).toBe(
      "/categories",
    );
  });

  test("an Advisory row says how many news items name it, only when some do", async () => {
    const app = renderAppAt("/", api);
    expect(await app.findByText("3 news items")).toBeTruthy();
    expect(app.queryByText(/^0 news items$/)).toBeNull();
  });

  test("a page that fails to load offers a retry", async () => {
    const app = renderAppAt("/", {
      ...api,
      "/api/advisories": { ...advisoryListWire([anAdvisorySummary()]), total: 30 },
    });
    const next = await app.findByRole("link", { name: "Next" });
    globalThis.fetch = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    fireEvent.click(next);
    expect(await app.findByText("Could not load Advisories.")).toBeTruthy();
  });

  test("j and k skip rows that are not shown", async () => {
    const app = renderAppAt("/", api);
    await app.findByText("CVE-2026-00002");
    const bulletin = (await app.findByText("PHP 8.5.1 released")).closest("a") as HTMLElement;
    // No stylesheet in tests, so say what hidden Advisory rows would.
    for (const row of document.querySelectorAll<HTMLElement>("[data-row]")) {
      row.checkVisibility = () => row === bulletin;
    }
    fireEvent.keyDown(document.body, { key: "j" });
    expect(document.activeElement).toBe(bulletin);
  });

  test("an unknown address offers search and Categories", async () => {
    const app = renderAppAt("/nowhere", api);
    const box = await app.findByRole("searchbox", { name: "Search everything" });
    expect(app.getByRole("link", { name: "Browse Categories" })).toBeTruthy();
    fireEvent.change(box, { target: { value: "php" } });
    fireEvent.submit(box.closest("form") as HTMLFormElement);
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/search"));
  });

  test("shows each Advisory as one row link, in the fixed order", async () => {
    const app = renderAppAt("/", api);
    const row = (await app.findByText("CVE-2026-00002")).closest("a");
    expect(row?.getAttribute("href")).toBe("/advisories/CVE-2026-00002");
    const text = row?.textContent ?? "";
    expect(text).toContain("High, score 8.1");
    expect(text.indexOf("High")).toBeLessThan(text.indexOf("CVE-2026-00002"));
    expect(text.indexOf("SQL injection")).toBeLessThan(text.indexOf("Exploited"));
    // At most two Product names, then "and N more"; whether a fix is stated, in words.
    expect(text).toContain("A, B and 2 more");
    expect(text).not.toContain("C,");
    expect(text).toContain("None stated");
  });

  test("a severity filter goes into the URL and the API query", async () => {
    const app = renderAppAt("/", api);
    fireEvent.click(await app.findByRole("button", { name: /^Critical/ }));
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
    expect(app.getByRole("switch", { name: "Exploited only" }).getAttribute("aria-checked")).toBe(
      "true",
    );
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
    expect(app.getByText("Data sources and status")).toBeTruthy();
  });

  test("pages by number in the URL, asking the API for that page's offset", async () => {
    const first = anAdvisorySummary({ id: "CVE-2026-10001" });
    const second = anAdvisorySummary({ id: "CVE-2026-10002" });
    const app = renderAppAt("/", {
      ...api,
      "/api/advisories": { ...advisoryListWire([first]), total: 30 },
      "/api/advisories?offset=25": { ...advisoryListWire([second]), total: 30 },
    });
    await app.findByText("CVE-2026-10001");
    expect(app.getByText("Showing 1–25 of 30")).toBeTruthy();
    expect(app.getByText("Previous").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(app.getByRole("link", { name: "Page 2" }));
    expect(await app.findByText("CVE-2026-10002")).toBeTruthy();
    expect(app.router.state.location.search).toMatchObject({ page: 2 });
    expect(app.getByText("Showing 26–30 of 30")).toBeTruthy();
    expect(app.getByRole("link", { name: "Page 1" }).getAttribute("aria-current")).toBeNull();
    expect(app.getByRole("link", { name: "Page 2" }).getAttribute("aria-current")).toBe("page");
    expect(app.queryByText("CVE-2026-10001")).toBeNull();
    fireEvent.click(app.getByRole("link", { name: "Previous" }));
    expect(await app.findByText("CVE-2026-10001")).toBeTruthy();
    expect(app.requests.filter((r) => r.includes("offset="))).toHaveLength(1);
  });

  test("a filter change goes back to page 1", async () => {
    const app = renderAppAt("/?page=2", {
      ...api,
      "/api/advisories": { ...advisoryListWire([anAdvisorySummary()]), total: 30 },
    });
    await app.findByRole("link", { name: "Page 1" });
    await app.router.navigate({ to: "/", search: (prev) => ({ ...prev, severity: "high" }) });
    await waitFor(() => expect(app.router.state.location.search).toEqual({ severity: "high" }));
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
