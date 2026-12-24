import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { productPageResponseSchema } from "@sti/core";
import { fireEvent, waitFor } from "@testing-library/react";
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

  test("Fix this first ranks this Product's Advisories in tiers, with reasons and a note", async () => {
    const app = renderAppAt("/products/php?tab=fix-first", api);
    const ranked = await app.findByRole("list", { name: "Fix this first" });
    expect(ranked.textContent).toContain("1 · Exploited");
    expect(ranked.textContent).toContain("Exploited (KEV, 2026-11-03) · EPSS 0.94 (2026-12-19)");
    const possible = app.getByRole("list", { name: "Possibly affects" });
    expect(possible.textContent).toContain("CVE-2026-00043");
    expect(app.getByText("How this is ranked")).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?product=php");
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
      expect(await app.findByText(/does not let the site save/)).toBeTruthy();
      fireEvent.keyDown(document.body, { key: "f" });
      expect(app.getByRole("status").textContent).toContain("does not let the site save");
    } finally {
      Object.defineProperty(window, "localStorage", { configurable: true, value: original });
    }
  });

  test("the Lifecycle tab shows each cycle's support dates, releases and their Source", async () => {
    const app = renderAppAt("/products/php?tab=lifecycle", api);
    const old = await app.findByRole("rowheader", { name: /7\.4/ });
    expect(old.textContent).toContain("End of life");
    expect(old.closest("tr")?.textContent).toContain("Ended 2022-11-28");
    expect(app.getByRole("rowheader", { name: /8\.5/ }).textContent).not.toContain("End of life");
    expect(app.getByRole("link", { name: /8\.5\.14/ }).getAttribute("href")).toBe(
      "https://www.php.net/8.5.14",
    );
    expect(app.getByText("Dates from endoflife.date.", { exact: false })).toBeTruthy();
  });

  test("the Coverage tab lists the Sources that cover this Product, with their health", async () => {
    const app = renderAppAt("/products/php?tab=coverage", api);
    expect(await app.findByRole("columnheader", { name: "Matches on" })).toBeTruthy();
    expect(app.getByRole("rowheader", { name: "NVD" })).toBeTruthy();
    expect(app.getByText("Failing")).toBeTruthy();
    expect(app.getByText("NVD answered 503")).toBeTruthy();
    expect(app.getByText("PHP is not covered: none of its Sources is working.")).toBeTruthy();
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
        coverage: [],
      }),
    });
    expect(
      await app.findByText("PHP is not covered: no Source can match its Identifiers."),
    ).toBeTruthy();
    expect(app.queryByRole("table")).toBeNull();
  });

  test("the Lifecycle tab says why a Product has no lifecycle data", async () => {
    const app = renderAppAt("/products/php?tab=lifecycle", {
      ...api,
      "/api/products/php": {
        ...api["/api/products/php"],
        lifecycle: [],
        releases: [],
        lifecycleSource: null,
      },
    });
    expect(
      await app.findByText("PHP has no endoflife.date Identifier in the Catalog."),
    ).toBeTruthy();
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
      await app.findByText("PHP is not covered: none of its Sources is working."),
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

  test("an unknown Product shows Not found", async () => {
    const app = renderAppAt("/products/nope", api);
    expect(await app.findByText("There is no such Product.", { exact: false })).toBeTruthy();
  });
});
