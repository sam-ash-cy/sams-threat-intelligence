import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { productFixesResponseSchema, productPageResponseSchema } from "@sti/core";
import { fireEvent, waitFor, within } from "@testing-library/react";
import {
  advisoryListWire,
  anAdvisorySummary,
  fixFirstWire,
  sourcesWire,
} from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const api = {
  "/api/products/php": productPageResponseSchema.encode({
    slug: "php",
    name: "PHP",
    vendor: { slug: "php-group", name: "The PHP Group" },
    description: "A language for the web.",
    website: "https://www.php.net",
    categories: [{ slug: "languages", name: "Languages" }],
    identifiers: [{ kind: "cpe", label: "cpe:2.3:a:php:php" }],
    feeds: ["https://www.php.net/feed.atom"],
    lifecycle: [
      {
        cycle: "8.5",
        releasedOn: "2025-11-20",
        latestVersion: "8.5.14",
        latestOn: "2026-12-17",
        supportUntil: "2999-12-31",
        eol: "no",
        lts: false,
      },
      {
        cycle: "7.4",
        releasedOn: "2019-11-28",
        latestVersion: "7.4.33",
        latestOn: null,
        supportUntil: null,
        eol: "2022-11-28",
        lts: false,
      },
    ],
    releases: [{ version: "8.5.14", releasedOn: "2026-12-17", url: "https://www.php.net/8.5.14" }],
    lifecycleSource: {
      name: "endoflife.date",
      homepage: "https://endoflife.date/",
      notice: "Dates from endoflife.date.",
    },
    stats: {
      advisories: 40,
      exploited: 3,
      bySeverity: { critical: 2, high: 10, medium: 20, low: 5, unscored: 3 },
      byYear: [
        { year: 2025, advisories: 15, exploited: 0 },
        { year: 2026, advisories: 25, exploited: 3 },
      ],
    },
    coverage: [
      {
        sourceId: "nvd",
        name: "NVD",
        matchesOn: ["cpe:2.3:a:php:php"],
        status: "failing",
        lastAttemptAt: new Date("2026-12-19T14:02:00Z"),
        lastSuccessAt: new Date("2026-12-18T14:02:00Z"),
        lastError: "NVD answered 503",
      },
    ],
  }),
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/products/php/fixes": productFixesResponseSchema.encode({
    items: [
      {
        ...anAdvisorySummary(),
        versions: [
          {
            sourceId: "osv",
            source: "OSV",
            affected: [">= 8.4.0, < 8.4.9"],
            fixed: ["8.4.9"],
          },
          { sourceId: "nvd", source: "NVD", affected: ["8.4.0"], fixed: [] },
        ],
        patches: [{ url: "https://github.com/php/php-src/commit/abc", source: "NVD" }],
        remediations: [
          {
            sourceId: "osv",
            kind: "workaround",
            details: "Turn off CGI mode.",
            url: null,
            products: ["PHP 8.4"],
          },
        ],
      },
      {
        ...anAdvisorySummary({ id: "CVE-2026-00002" }),
        versions: [],
        patches: [],
        remediations: [],
      },
    ],
    total: 1,
    nextCursor: null,
  }),
  "/api/fix-first": fixFirstWire(),
  "/api/sources": sourcesWire([{}, { id: "osv", attribution: null, status: "failing" }]),
  "/api/categories": { items: [] },
};

describe("Product page", () => {
  test("shows the header and its Advisories, asking the API for this Product only", async () => {
    const app = renderAppAt("/products/php", api);
    expect(await app.findByRole("heading", { level: 1, name: "PHP" })).toBeTruthy();
    const crumbs = app.getByRole("navigation", { name: "Breadcrumbs" });
    expect(crumbs.textContent).toMatch(/^Categories \/ Languages \/ PHP$/);
    expect(crumbs.querySelector("[aria-current=page]")?.textContent).toBe("PHP");
    expect(app.getByText("cpe:2.3:a:php:php")).toBeTruthy();
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?product=php");
  });

  test("Fix this first is always shown, in tiers, with reasons and a note", async () => {
    const app = renderAppAt("/products/php?tab=coverage", api);
    const ranked = await app.findByRole("list", { name: "Fix this first" });
    expect(ranked.textContent).toContain("Tier 1: Exploited");
    expect(ranked.textContent).toContain(
      "Why: Exploited (KEV, 2026-11-03); EPSS 0.94 (2026-12-19)",
    );
    const possible = app.getByRole("list", { name: "Possibly affects" });
    expect(possible.textContent).toContain("CVE-2026-00043");
    expect(app.getByText("How this is ranked")).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?product=php&limit=5");
    expect(app.queryByText(/\bADR\b/)).toBeNull();
  });

  test("Follow is remembered in this browser, by button or by pressing f", async () => {
    const app = renderAppAt("/products/php", api);
    const button = await app.findByRole("button", { name: "Follow PHP" });
    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("sti.following")).toContain('"php"');
    fireEvent.keyDown(document.body, { key: "f" });
    await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("false"));
  });

  test("Follow says why when the browser blocks site storage, instead of doing nothing", async () => {
    const app = renderAppAt("/products/php", api);
    const button = await app.findByRole("button", { name: "Follow PHP" });
    const original = window.localStorage;
    const blocked = () => {
      throw new Error("SecurityError");
    };
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: { getItem: blocked, setItem: blocked, clear: () => {} },
    });
    try {
      fireEvent.click(button);
      expect(
        await within(app.getByRole("main")).findByText(/does not let the site save/),
      ).toBeTruthy();
      fireEvent.keyDown(document.body, { key: "f" });
      expect(app.getByRole("status").textContent).toContain("does not let the site save");
    } finally {
      Object.defineProperty(window, "localStorage", { configurable: true, value: original });
    }
  });

  test("the latest version, supported cycles and every cycle's dates are shown above the tabs", async () => {
    const app = renderAppAt("/products/php?tab=coverage", api);
    const support = await app.findByRole("region", { name: "Releases and support" });
    expect(support.textContent).toContain("Latest version 8.5.14, released 2026-12-17");
    expect(support.textContent).toContain("Supported: 8.5. 1 cycle has reached end of life.");
    const old = app.getByRole("rowheader", { name: /7\.4/ });
    expect(old.textContent).toContain("End of life");
    expect(old.closest("tr")?.textContent).toContain("Ended 2022-11-28");
    expect(app.getByRole("rowheader", { name: /8\.5/ }).textContent).not.toContain("End of life");
    expect(app.getByText("Dates from endoflife.date.", { exact: false })).toBeTruthy();
  });

  test("the Releases and Bulletins tab lists the recent releases with their links", async () => {
    const app = renderAppAt("/products/php?tab=bulletins", api);
    const releases = await app.findByRole("list", { name: "Recent releases" });
    expect(releases.querySelector("a")?.getAttribute("href")).toBe("https://www.php.net/8.5.14");
    expect(app.requests).toContain("/api/bulletins?product=php");
  });

  test("the Advisories tab counts them: in all, share Exploited, by severity and per year", async () => {
    const app = renderAppAt("/products/php", api);
    const counts = await app.findByRole("region", { name: "By severity" });
    expect(counts.textContent).toContain(
      "40 advisories, 3 known to be exploited (8%, in CISA KEV).",
    );
    expect(counts.textContent).toContain("2Critical");
    const years = app.getByRole("region", { name: "By year published" }).textContent ?? "";
    expect(years).toContain("(2025)");
    expect(years.indexOf("(2025)")).toBeLessThan(years.indexOf("(2026)"));
  });

  test("the Fixes tab shows each Source's affected and fixed versions and Patch links", async () => {
    const app = renderAppAt("/products/php?tab=fixes", api);
    expect(await app.findByText("fixed in 8.4.9")).toBeTruthy();
    expect(app.getByText("affected >= 8.4.0, < 8.4.9", { exact: false })).toBeTruthy();
    expect(app.getByRole("link", { name: /php-src\/commit\/abc/ }).getAttribute("href")).toBe(
      "https://github.com/php/php-src/commit/abc",
    );
    expect(app.getByText("No Source states a fix yet.")).toBeTruthy();
    // The vendor's own remediations, with the Source's name from the same item.
    expect(app.getByText("Turn off CGI mode.")).toBeTruthy();
    expect(app.getByText("From OSV")).toBeTruthy();
    expect(app.requests).toContain("/api/products/php/fixes");
  });

  test("the Coverage tab lists the Sources that cover this Product, with their health", async () => {
    const app = renderAppAt("/products/php?tab=coverage", api);
    expect(await app.findByRole("columnheader", { name: "Matches on" })).toBeTruthy();
    expect(app.getByRole("rowheader", { name: "NVD" })).toBeTruthy();
    expect(app.getByText("Failing")).toBeTruthy();
    // The error text is for the Admin page, not visitors.
    expect(app.queryByText("NVD answered 503")).toBeNull();
    expect(app.getByText("PHP is not covered: none of its data sources is working.")).toBeTruthy();
  });

  test("the Coverage tab says when no Source can match the Product at all", async () => {
    const app = renderAppAt("/products/php?tab=coverage", {
      ...api,
      "/api/products/php": productPageResponseSchema.encode({
        slug: "php",
        name: "PHP",
        vendor: null,
        description: null,
        website: null,
        categories: [],
        identifiers: [],
        feeds: [],
        lifecycle: [],
        releases: [],
        lifecycleSource: null,
        stats: {
          advisories: 0,
          exploited: 0,
          bySeverity: {
            critical: 0,
            high: 0,
            medium: 0,
            low: 0,
            unscored: 0,
          },
          byYear: [],
        },
        coverage: [],
      }),
    });
    expect(
      await app.findByText("PHP is not covered: no data source can match its identifiers."),
    ).toBeTruthy();
    expect(app.queryByRole("table")).toBeNull();
  });

  test("without lifecycle data or Advisories, those parts are left out", async () => {
    const app = renderAppAt("/products/php", {
      ...api,
      "/api/products/php": {
        ...api["/api/products/php"],
        lifecycle: [],
        releases: [],
        lifecycleSource: null,
        stats: { ...api["/api/products/php"].stats, advisories: 0 },
      },
    });
    expect(await app.findByRole("heading", { level: 1, name: "PHP" })).toBeTruthy();
    const releases = app.getByRole("region", { name: "Releases and support" });
    expect(releases.textContent).toContain("Our sources state no release cycles for PHP.");
    expect(app.queryByRole("region", { name: "By severity" })).toBeNull();
  });

  test("a working endoflife.date does not count as cover: it reports no Advisories", async () => {
    const php = api["/api/products/php"];
    const app = renderAppAt("/products/php?tab=coverage", {
      ...api,
      "/api/products/php": {
        ...php,
        coverage: [
          ...php.coverage,
          { ...php.coverage[0], sourceId: "endoflife-date", status: "working", lastError: null },
        ],
      },
    });
    expect(
      await app.findByText("PHP is not covered: none of its data sources is working."),
    ).toBeTruthy();
  });

  test("a slug the API refuses as invalid also shows Not found, not a retry", async () => {
    const app = renderAppAt("/products/WordPress", {
      ...api,
      "/api/products/WordPress": Response.json(
        { error: { code: "invalid-request", message: "Invalid request.", fields: ["slug"] } },
        { status: 400 },
      ),
    });
    expect(await app.findByText("There is no such Product.", { exact: false })).toBeTruthy();
  });

  test("links to its Vendor and shows its description", async () => {
    const app = renderAppAt("/products/php", api);
    const vendor = await app.findByRole("link", { name: "The PHP Group" });
    expect(vendor.getAttribute("href")).toBe("/vendors/php-group");
    expect(app.getByText("A language for the web.")).toBeTruthy();
  });

  test("a full Fix this first list links to the whole list on its own page", async () => {
    const one = fixFirstWire().items[0];
    const five = Array.from({ length: 5 }, (_, i) => ({ ...one, id: `CVE-2026-1000${i}` }));
    const app = renderAppAt("/products/php?tab=coverage", {
      ...api,
      "/api/fix-first": { ...fixFirstWire(), items: five, total: 9 },
    });
    const more = await app.findByRole("link", { name: "See the full Fix this first list for PHP" });
    expect(more.getAttribute("href")).toBe("/fix-first?product=php");
  });

  test("a cycle with no stated end of life is not called supported", async () => {
    const php = api["/api/products/php"];
    const app = renderAppAt("/products/php?tab=coverage", {
      ...api,
      "/api/products/php": {
        ...php,
        lifecycle: [...php.lifecycle, { ...php.lifecycle[1], cycle: "9.0", eol: null }],
      },
    });
    const support = await app.findByRole("region", { name: "Releases and support" });
    expect(support.textContent).toContain("Supported: 8.5.");
    expect(support.textContent).toContain("End of life not stated for 1.");
  });

  test("releases without cycles still credit their Source", async () => {
    const app = renderAppAt("/products/php?tab=bulletins", {
      ...api,
      "/api/products/php": { ...api["/api/products/php"], lifecycle: [] },
    });
    expect(await app.findByRole("list", { name: "Recent releases" })).toBeTruthy();
    expect(app.getByText("Our sources state no release cycles for PHP.")).toBeTruthy();
    expect(app.getByText("Dates from endoflife.date.", { exact: false })).toBeTruthy();
  });

  test("an unknown Product shows Not found", async () => {
    const app = renderAppAt("/products/nope", api);
    expect(await app.findByText("There is no such Product.", { exact: false })).toBeTruthy();
  });
});
