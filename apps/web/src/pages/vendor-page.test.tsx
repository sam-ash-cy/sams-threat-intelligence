import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { vendorPageResponseSchema } from "@sti/core";
import { act, fireEvent } from "@testing-library/react";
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
  "/api/vendors/microsoft": vendorPageResponseSchema.encode({
    slug: "microsoft",
    name: "Microsoft",
    description: "Makes Windows and Office.",
    website: "https://www.microsoft.com",
    securityUrl: "https://msrc.microsoft.com",
    products: [
      { slug: "edge", name: "Edge" },
      { slug: "windows", name: "Windows" },
    ],
    coverage: {
      uncoveredProducts: ["edge"],
      sources: [
        { sourceId: "nvd", name: "NVD", feedUrl: null, status: "working", productCount: 1 },
        {
          sourceId: "feed:a",
          name: "github.com feed",
          feedUrl: "https://github.com/microsoft/edge/releases.atom",
          status: null,
          productCount: 1,
        },
      ],
    },
  }),
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": { items: [], nextCursor: null },
  "/api/sources": sourcesWire(),
  "/api/categories": { items: [] },
  "/api/vendors": {
    items: [
      {
        slug: "microsoft",
        name: "Microsoft",
        productSlugs: ["edge", "windows"],
        advisories: {
          bySeverity: { critical: 4, high: 1, medium: 0, low: 0, unscored: 0 },
          exploited: 2,
        },
      },
    ],
  },
  "/api/products": {
    items: [
      {
        slug: "windows",
        name: "Windows",
        vendor: "Microsoft",
        category: null,
        advisories: {
          bySeverity: { critical: 4, high: 0, medium: 0, low: 0, unscored: 0 },
          exploited: 2,
        },
      },
    ],
  },
};

describe("the Vendor page", () => {
  test("shows its text, links and Products, and its Products' Advisories", async () => {
    const app = renderAppAt("/vendors/microsoft", api);
    expect(await app.findByRole("heading", { level: 1, name: "Microsoft" })).toBeTruthy();
    expect(app.getByText("Makes Windows and Office.")).toBeTruthy();
    expect(app.getByRole("link", { name: /Security page/ }).getAttribute("href")).toBe(
      "https://msrc.microsoft.com",
    );
    expect(app.getByRole("link", { name: /Website/ }).getAttribute("href")).toBe(
      "https://www.microsoft.com",
    );
    expect(app.getByRole("link", { name: /^Windows/ }).getAttribute("href")).toBe(
      "/products/windows",
    );
    expect(
      await app.findByRole("list", { name: "Advisories of Windows by severity" }),
    ).toBeTruthy();
    const exploited = await app.findByRole("link", { name: /2 exploited/ });
    expect(exploited.getAttribute("href")).toBe("/vendors/microsoft?tab=advisories&exploited=true");
    expect(app.requests).toContain("/api/products?slug=edge,windows");
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?vendor=microsoft");
  });

  test("shows Fix this first across its Products", async () => {
    const app = renderAppAt("/vendors/microsoft?tab=fix-first", {
      ...api,
      "/api/fix-first": fixFirstWire(),
    });
    expect(await app.findByRole("list", { name: "Fix this first" })).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?vendor=microsoft&limit=25");
  });

  test("sums up the Coverage of its Products", async () => {
    const app = renderAppAt("/vendors/microsoft?tab=coverage", api);
    expect(await app.findByText("1 of 2 Products is not covered: Edge.")).toBeTruthy();
    expect(app.getByRole("row", { name: /NVD/ }).textContent).toContain("1 of 2");
    expect(app.getByText("https://github.com/microsoft/edge/releases.atom")).toBeTruthy();
  });

  test("can be followed", async () => {
    const app = renderAppAt("/vendors/microsoft", api);
    const button = await app.findByRole("button", { name: "Follow Microsoft" });
    act(() => fireEvent.click(button));
    expect(app.getByRole("button", { name: "Unfollow Microsoft" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("sti.following") ?? "{}").vendors).toEqual([
      "microsoft",
    ]);
  });

  test("an unknown Vendor shows Not found", async () => {
    const app = renderAppAt("/vendors/nope", api);
    expect(await app.findByText("There is no such Vendor.", { exact: false })).toBeTruthy();
  });
});
