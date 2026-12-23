import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { vendorPageResponseSchema } from "@sti/core";
import { act, fireEvent } from "@testing-library/react";
import { advisoryListWire, anAdvisorySummary, sourcesWire } from "../test/api-fixtures.ts";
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
  }),
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": { items: [], nextCursor: null },
  "/api/sources": sourcesWire(),
  "/api/categories": { items: [] },
};

describe("the Vendor page", () => {
  test("shows its text, links and Products, and its Products' Advisories", async () => {
    const app = renderAppAt("/vendors/microsoft", api);
    expect(await app.findByRole("heading", { level: 1, name: "Microsoft" })).toBeTruthy();
    expect(app.getByText("Makes Windows and Office.")).toBeTruthy();
    expect(app.getByRole("link", { name: /Security page/ }).getAttribute("href")).toBe(
      "https://msrc.microsoft.com",
    );
    expect(app.getByRole("link", { name: "Windows" }).getAttribute("href")).toBe(
      "/products/windows",
    );
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests.some((r) => r.includes("product=edge,windows"))).toBe(true);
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
