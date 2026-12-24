import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { act, fireEvent } from "@testing-library/react";
import { follow, followProduct } from "../following/following-store.ts";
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
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": { items: [], nextCursor: null },
  "/api/fix-first": fixFirstWire(),
  "/api/sources": sourcesWire(),
  "/api/categories": { items: [] },
  "/api/products": { items: [{ slug: "php", name: "PHP" }] },
  "/api/vendors": {
    items: [{ slug: "microsoft", name: "Microsoft", productSlugs: ["edge", "windows"] }],
  },
};

describe("Following", () => {
  test("with nothing followed, says how to start and asks the API for nothing", async () => {
    const app = renderAppAt("/following", api);
    expect(await app.findByText(/not following anything yet/)).toBeTruthy();
    expect(app.requests.some((r) => r.startsWith("/api/advisories"))).toBe(false);
    expect(app.requests.some((r) => r.startsWith("/api/products"))).toBe(false);
  });

  test("lists Advisories for the followed Products in one request, and can unfollow", async () => {
    followProduct("php");
    followProduct("wordpress");
    const app = renderAppAt("/following", api);
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?product=php,wordpress");
    expect(app.requests).toContain("/api/stats?product=php,wordpress");
    // The top of the ranking sits above the feed, over the same Follows (ADR-0047).
    expect(await app.findByText("CVE-2026-00042")).toBeTruthy();
    expect(app.getByText(/Exploited \(KEV, 2026-11-03\)/)).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?product=php,wordpress&limit=10");
    act(() => fireEvent.click(app.getByRole("button", { name: "Unfollow php" })));
    expect(app.queryByRole("button", { name: "Unfollow php" })).toBeNull();
  });

  test("shows followed Products by name, and marks one no longer in the Catalog", async () => {
    followProduct("php");
    followProduct("gone-now");
    const app = renderAppAt("/following", api);
    expect(await app.findByRole("link", { name: "PHP" })).toBeTruthy();
    expect(app.requests).toContain("/api/products?slug=gone-now,php");
    expect(await app.findByText("(no longer tracked)", { exact: false })).toBeTruthy();
    expect(app.queryByRole("link", { name: /gone-now/ })).toBeNull();
    act(() => fireEvent.click(app.getByRole("button", { name: "Unfollow gone-now" })));
    expect(app.queryByText("(no longer tracked)", { exact: false })).toBeNull();
  });

  test("a followed Vendor is asked for by slug, so its later Products count too", async () => {
    follow("vendors", "microsoft");
    followProduct("php");
    const app = renderAppAt("/following", api);
    expect(await app.findByRole("link", { name: "Microsoft (Vendor)" })).toBeTruthy();
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/vendors?slug=microsoft");
    expect(app.requests).toContain("/api/advisories?product=php&vendor=microsoft");
    expect(app.requests).toContain("/api/stats?product=php&vendor=microsoft");
    expect(app.requests.filter((r) => r.startsWith("/api/advisories"))).toHaveLength(1);
    act(() => fireEvent.click(app.getByRole("button", { name: "Unfollow microsoft" })));
    expect(app.queryByRole("link", { name: "Microsoft (Vendor)" })).toBeNull();
  });

  test("still lists a followed Vendor's Advisories when its name cannot be read", async () => {
    follow("vendors", "microsoft");
    const app = renderAppAt("/following", {
      ...api,
      "/api/vendors": Response.json(
        { error: { code: "internal", message: "Something went wrong." } },
        { status: 500 },
      ),
    });
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?vendor=microsoft");
  });

  test("a file that is not an export is refused with a message", async () => {
    const app = renderAppAt("/following", api);
    const input = (await app.findByLabelText("Following file to import")) as HTMLInputElement;
    const file = new File(["nope"], "following.json", { type: "application/json" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await app.findByText("That file is not a Following export.")).toBeTruthy();
  });
});
