import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { follow, importFollowing } from "../following/following-store.ts";
import {
  advisoryListWire,
  anAdvisorySummary,
  fixFirstWire,
  sourcesWire,
} from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const noAdvisories = {
  bySeverity: { critical: 0, high: 0, medium: 0, low: 0, unscored: 0 },
  exploited: 0,
};

const api = {
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": { items: [], nextCursor: null },
  "/api/fix-first": fixFirstWire(),
  "/api/sources": sourcesWire(),
  "/api/categories": { items: [] },
  "/api/products": {
    items: [
      {
        slug: "php",
        name: "PHP",
        vendor: "The PHP Group",
        category: null,
        advisories: noAdvisories,
      },
    ],
  },
  "/api/vendors": {
    items: [
      {
        slug: "microsoft",
        name: "Microsoft",
        productSlugs: ["edge", "windows"],
        advisories: noAdvisories,
      },
    ],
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
    follow("products", "php");
    follow("products", "wordpress");
    const app = renderAppAt("/following", api);
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/advisories?product=php,wordpress");
    expect(app.requests).toContain("/api/stats?product=php,wordpress");
    // The top of the ranking sits above the feed, over the same Follows.
    expect(await app.findByText("CVE-2026-00042")).toBeTruthy();
    expect(app.getByText(/Exploited \(KEV, 2026-11-03\)/)).toBeTruthy();
    expect(app.requests).toContain("/api/fix-first?product=php,wordpress&limit=10");
    const unfollowPhp = await app.findByRole("button", { name: "Unfollow PHP" });
    act(() => fireEvent.click(unfollowPhp));
    expect(app.queryByRole("button", { name: "Unfollow PHP" })).toBeNull();
  });

  test("names stay while the changed list is asked for again", async () => {
    follow("products", "php");
    follow("products", "wordpress");
    const app = renderAppAt("/following", api);
    await app.findByRole("link", { name: "PHP" });
    act(() => fireEvent.click(app.getByRole("button", { name: "Unfollow wordpress" })));
    expect(app.getByRole("link", { name: "PHP" })).toBeTruthy();
  });

  test("shows followed Products by name, and marks one no longer in the Catalog", async () => {
    follow("products", "php");
    follow("products", "gone-now");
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
    follow("products", "php");
    const app = renderAppAt("/following", api);
    expect(await app.findByRole("link", { name: "Microsoft" })).toBeTruthy();
    expect(await app.findByText("CVE-2026-00001")).toBeTruthy();
    expect(app.requests).toContain("/api/vendors?slug=microsoft");
    expect(app.requests).toContain("/api/advisories?product=php&vendor=microsoft");
    expect(app.requests).toContain("/api/stats?product=php&vendor=microsoft");
    // The list, and the hero's count of exploited ones.
    expect(app.requests).toContain(
      "/api/advisories?product=php&vendor=microsoft&exploited=true&limit=1",
    );
    expect(app.requests.filter((r) => r.startsWith("/api/advisories"))).toHaveLength(2);
    act(() => fireEvent.click(app.getByRole("button", { name: "Unfollow Vendor Microsoft" })));
    expect(app.queryByRole("link", { name: "Microsoft" })).toBeNull();
  });

  test("says the list stays in this browser, and heads Vendors and Products apart", async () => {
    follow("vendors", "microsoft");
    follow("products", "php");
    const app = renderAppAt("/following", api);
    expect(await app.findByRole("heading", { name: "Vendors (1)" })).toBeTruthy();
    expect(app.getByRole("heading", { name: "Products (1)" })).toBeTruthy();
    expect(app.getByText(/kept in this browser only/)).toBeTruthy();
  });

  test("followed Products are a table of 25 a page, each still removable", async () => {
    for (let i = 10; i < 40; i++) follow("products", `p${i}`);
    const app = renderAppAt("/following", api);
    const table = await app.findByRole("table", { name: "Followed Products" });
    expect(within(table).getAllByRole("button")).toHaveLength(25);
    expect(app.getByText("Showing 1–25 of 30")).toBeTruthy();
    fireEvent.click(app.getByRole("link", { name: "Page 2" }));
    await waitFor(() => expect(within(table).getAllByRole("button")).toHaveLength(5));
    expect(app.router.state.location.search).toMatchObject({ productsPage: 2 });
    act(() => fireEvent.click(within(table).getByRole("button", { name: "Unfollow p39" })));
    expect(within(table).getAllByRole("button")).toHaveLength(4);
  });

  test("the Products tile counts every followed Product, not only the ones asked for", async () => {
    // One at a time takes seconds: write the browser's list as an import does.
    importFollowing(
      JSON.stringify({ version: 1, productSlugs: Array.from({ length: 205 }, (_, i) => `p${i}`) }),
    );
    const app = renderAppAt("/following", api);
    expect(await app.findByRole("heading", { name: "Products (205)" })).toBeTruthy();
    const tiles = within(app.getByRole("main")).getAllByRole("listitem");
    expect(tiles.find((t) => t.textContent?.startsWith("Products"))?.textContent).toContain("205");
  });

  test("names the followed Products of the page shown, and lists Advisories for them all", async () => {
    const slugs = Array.from({ length: 1_500 }, (_, i) => `p${i + 1_000}`);
    importFollowing(JSON.stringify({ version: 1, productSlugs: slugs }));
    const app = renderAppAt("/following?productsPage=60", api);
    await app.findByRole("heading", { name: "Products (1500)" });
    const asked = (path: string) =>
      app.requests
        .filter((r) => r.startsWith(`${path}?`))
        .map((r) => new URL(r, "http://x").searchParams);
    await waitFor(() => expect(asked("/api/advisories")).not.toHaveLength(0));
    expect(asked("/api/products").map((p) => p.get("slug"))).toEqual([slugs.slice(-25).join(",")]);
    for (const path of ["/api/advisories", "/api/stats", "/api/fix-first"]) {
      for (const params of asked(path)) expect(params.get("product")).toBe(slugs.join(","));
    }
    // Too long for a link, so a button asks for the CSV.
    fireEvent.click(await app.findByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(asked("/api/advisories.csv")).toHaveLength(1));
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
    expect(
      await within(app.getByRole("main")).findByText("That file is not a Following export."),
    ).toBeTruthy();
  });
});
