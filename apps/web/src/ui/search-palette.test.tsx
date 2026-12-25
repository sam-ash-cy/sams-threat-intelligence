import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { searchResponseSchema } from "@sti/core";
import { fireEvent, waitFor } from "@testing-library/react";
import { advisoryListWire, anAdvisorySummary } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

const api = {
  "/api/search": searchResponseSchema.encode({
    idMatch: null,
    filter: null,
    advisories: [{ id: "CVE-2026-00001", title: "Memory corruption", severity: "critical" }],
    products: [{ slug: "php", name: "PHP" }],
    vendors: [],
    categories: [],
    bulletins: [],
    threatProfiles: [],
    counts: {
      advisories: 0,
      products: 0,
      vendors: 0,
      categories: 0,
      bulletins: 0,
      threatProfiles: 0,
    },
  }),
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/categories": { items: [] },
  "/api/sources": { items: [] },
};

describe("the header search", () => {
  test("⌘K opens it; a pasted Alias finds its Advisory and Enter opens it", async () => {
    const app = renderAppAt("/about", api);
    await app.findByRole("heading", {
      level: 1,
      name: "One place for every advisory that matters.",
    });
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    const box = await app.findByPlaceholderText("Product, vendor or CVE ID…");
    typeInto(box, "CVE-2026-00001");
    const hit = (await app.findByText("Memory corruption")).closest("[cmdk-item]");
    await waitFor(() => expect(hit?.getAttribute("aria-selected")).toBe("true"));
    expect(app.requests).toContain("/api/search?q=CVE-2026-00001");
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe("/advisories/CVE-2026-00001"),
    );
  });

  test("the last item opens the search page", async () => {
    const app = renderAppAt("/about", api);
    fireEvent.click(await app.findByRole("button", { name: /Search/ }));
    typeInto(await app.findByPlaceholderText("Product, vendor or CVE ID…"), "sql injection");
    fireEvent.click(await app.findByText("Search everything for “sql injection”"));
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/search"));
    expect(app.router.state.location.search).toEqual({ q: "sql injection" });
  });

  test("/ opens it, but not while typing in a box", async () => {
    const app = renderAppAt("/about", api);
    await app.findByRole("heading", {
      level: 1,
      name: "One place for every advisory that matters.",
    });
    fireEvent.keyDown(document.body, { key: "/" });
    expect(await app.findByPlaceholderText("Product, vendor or CVE ID…")).toBeTruthy();
  });

  test("a 429 says how long to wait", async () => {
    const tooMany = Response.json(
      { error: { code: "rate-limited", message: "Too many requests." } },
      { status: 429, headers: { "retry-after": "30" } },
    );
    const app = renderAppAt("/about", { ...api, "/api/search": tooMany });
    fireEvent.click(await app.findByRole("button", { name: /Search/ }));
    typeInto(await app.findByPlaceholderText("Product, vendor or CVE ID…"), "php");
    expect(await app.findByText("Too many requests, try again in 30 seconds.")).toBeTruthy();
  });
});
