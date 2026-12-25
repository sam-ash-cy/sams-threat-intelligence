import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { act, fireEvent, within } from "@testing-library/react";
import { follow } from "../following/following-store.ts";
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

  test("more than 20 followed Products become a compact list, each still removable", async () => {
    for (let i = 10; i < 31; i++) follow("products", `p${i}`);
    const app = renderAppAt("/following", api);
    const list = await app.findByRole("list", { name: "Followed Products" });
    expect(list.className).toContain("grid");
    expect(within(list).getAllByRole("button")).toHaveLength(21);
    act(() => fireEvent.click(within(list).getByRole("button", { name: "Unfollow p30" })));
    expect(within(list).getAllByRole("button")).toHaveLength(20);
    expect(list.className).not.toContain("grid");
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
