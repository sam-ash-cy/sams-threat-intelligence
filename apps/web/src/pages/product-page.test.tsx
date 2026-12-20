import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { productPageResponseSchema } from "@sti/core";
import { fireEvent, waitFor } from "@testing-library/react";
import { advisoryListWire, anAdvisorySummary, sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const api = {
  "/api/products/php": productPageResponseSchema.encode({
    slug: "php",
    name: "PHP",
    categories: [{ slug: "languages", name: "Languages" }],
    identifiers: [{ kind: "cpe", label: "cpe:2.3:a:php:php" }],
    feeds: ["https://www.php.net/feed.atom"],
  }),
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/sources": sourcesWire([{}, { id: "osv", attribution: null, status: "failing" }]),
  "/api/categories": { items: [] },
};

describe("Product page", () => {
  test("shows the header and its Advisories, asking the API for this Product only", async () => {
    const app = renderAppAt("/products/php", api);
    expect(await app.findByRole("heading", { level: 1, name: "PHP" })).toBeTruthy();
    expect(app.getByText("cpe:2.3:a:php:php")).toBeTruthy();
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?product=php");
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

  test("the Coverage tab lists each Source's health in a table with headers", async () => {
    const app = renderAppAt("/products/php?tab=coverage", api);
    expect(await app.findByRole("columnheader", { name: "Status" })).toBeTruthy();
    expect(app.getByText("Failing")).toBeTruthy();
    expect(app.getByText("osv")).toBeTruthy();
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

  test("an unknown Product shows Not found", async () => {
    const app = renderAppAt("/products/nope", api);
    expect(await app.findByText("There is no such Product.", { exact: false })).toBeTruthy();
  });
});
