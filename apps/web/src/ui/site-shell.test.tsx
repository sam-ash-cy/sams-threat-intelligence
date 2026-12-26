import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { fireEvent, waitFor, within } from "@testing-library/react";
import {
  advisoryListWire,
  anAdvisorySummary,
  bulletinListWire,
  categoriesWire,
  sourcesWire,
  statsWire,
} from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

const api = {
  "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  "/api/bulletins": bulletinListWire([]),
  "/api/categories": categoriesWire([
    { slug: "web", name: "Web", productCount: 3, section: true },
    { slug: "cms", name: "CMS", productCount: 2, parents: [{ slug: "web", position: 0 }] },
  ]),
  "/api/sources": sourcesWire(),
  "/api/stats": statsWire(),
};

describe("phone menu drawer", () => {
  test("takes focus, closes on Escape and gives focus back to its button", async () => {
    const app = renderAppAt("/", api);
    const button = await app.findByRole("button", { name: "Menu" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.focus();
    fireEvent.click(button);
    const drawer = await app.findByRole("dialog", { name: "Menu" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));
    expect(
      within(drawer).getByRole("link", { name: "Advisories" }).getAttribute("aria-current"),
    ).toBe("page");
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    await waitFor(() => expect(app.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  test("the close button and following a link both shut it", async () => {
    const app = renderAppAt("/", api);
    const button = await app.findByRole("button", { name: "Menu" });
    fireEvent.click(button);
    fireEvent.click(await app.findByRole("button", { name: "Close menu" }));
    await waitFor(() => expect(app.queryByRole("dialog")).toBeNull());
    fireEvent.click(button);
    const drawer = await app.findByRole("dialog", { name: "Menu" });
    fireEvent.click(within(drawer).getByRole("link", { name: "About" }));
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/about"));
    await waitFor(() => expect(app.queryByRole("dialog")).toBeNull());
  });

  test("leaving the page, as Back does, shuts it", async () => {
    const app = renderAppAt("/", api);
    fireEvent.click(await app.findByRole("button", { name: "Menu" }));
    await app.findByRole("dialog", { name: "Menu" });
    await app.router.navigate({ to: "/about" });
    await waitFor(() => expect(app.queryByRole("dialog")).toBeNull());
  });

  test("Categories open one level, and the filter box finds a child", async () => {
    const app = renderAppAt("/", api);
    fireEvent.click(await app.findByRole("button", { name: "Menu" }));
    const drawer = await app.findByRole("dialog", { name: "Menu" });
    const toggle = await within(drawer).findByRole("button", { name: "Web subcategories" });
    expect(within(drawer).queryByRole("link", { name: /CMS/ })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(within(drawer).getByRole("link", { name: /CMS/ })).toBeTruthy();
    fireEvent.click(toggle);
    const box = within(drawer).getByRole("searchbox", { name: "Filter Categories" });
    typeInto(box, "cms");
    expect(within(drawer).getByRole("link", { name: /CMS/ })).toBeTruthy();
    // The parent matches too ("Web"): a matching child still shows.
    typeInto(box, "s");
    expect(within(drawer).getByRole("link", { name: /CMS/ })).toBeTruthy();
  });
});

const tooMany = () =>
  Response.json(
    { error: { code: "rate-limited", message: "Too many requests." } },
    { status: 429, headers: { "retry-after": "30" } },
  );

describe("failed filter lists", () => {
  test("say so with a retry, not an empty list", async () => {
    const app = renderAppAt("/", {
      ...api,
      "/api/categories": { not: "the contract" },
      "/api/sources": { not: "the contract" },
    });
    const filters = within(await app.findByRole("complementary", { name: "Filters" }));
    await waitFor(() => expect(filters.getAllByRole("alert")).toHaveLength(2));
    expect(filters.queryByRole("combobox")).toBeNull();
    const before = app.requests.filter((r) => r === "/api/sources").length;
    for (const button of filters.getAllByRole("button", { name: "Try again" })) {
      fireEvent.click(button);
    }
    await waitFor(() =>
      expect(app.requests.filter((r) => r === "/api/sources").length).toBeGreaterThan(before),
    );
  });

  test("the Categories menu says how long a 429 asks to wait", async () => {
    const app = renderAppAt("/about", { ...api, "/api/categories": tooMany() });
    fireEvent.click(await app.findByRole("button", { name: "Menu" }));
    const drawer = within(await app.findByRole("dialog", { name: "Menu" }));
    const alert = await drawer.findByRole("alert");
    expect(alert.textContent).toContain("try again in 30 seconds");
    expect(drawer.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("freshness", () => {
  test("no banner while every Source is current", async () => {
    const app = renderAppAt("/", api);
    expect(await app.findByText(/Every data source is up to date/)).toBeTruthy();
    expect(app.queryByRole("link", { name: "See data sources and status" })).toBeNull();
  });

  test("partial data shows the banner and never claims all is current", async () => {
    const app = renderAppAt("/about", {
      ...api,
      "/api/sources": sourcesWire([{}], { freshness: "partial", sourcesBehind: 2 }),
    });
    const link = await app.findByRole("link", { name: "See data sources and status" });
    expect(link.closest("[role=status]")?.textContent).toContain("2 data sources are late.");
    expect(app.queryByText(/Every data source is up to date/)).toBeNull();
  });

  test("stale data says so", async () => {
    const app = renderAppAt("/", {
      ...api,
      "/api/sources": sourcesWire([{}], { freshness: "stale", sourcesBehind: 1 }),
    });
    const link = await app.findByRole("link", { name: "See data sources and status" });
    expect(link.closest("[role=status]")?.textContent).toContain(
      "Data may be out of date: 1 data source is late.",
    );
  });
});

describe("Data sources and status", () => {
  test("marks a Source that is behind and one that never synced", async () => {
    const app = renderAppAt("/status", {
      ...api,
      "/api/sources": sourcesWire([{ behind: true }, { id: "osv", lastSuccessAt: null }]),
    });
    expect(await app.findByText("Late")).toBeTruthy();
    expect(app.getByText("Never synced")).toBeTruthy();
  });
});

describe("filters", () => {
  test("active filters are chips that remove themselves, and Reset clears them all", async () => {
    const app = renderAppAt("/?severity=critical,high&exploited=true&q=php", api);
    fireEvent.click(await app.findByRole("button", { name: "Remove filter Severity: High" }));
    await waitFor(() =>
      expect(app.router.state.location.search).toEqual({
        severity: "critical",
        exploited: true,
        q: "php",
      }),
    );
    fireEvent.click(app.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(app.router.state.location.search).toEqual({ q: "php" }));
    // The pressed button is gone; focus stays with the results, not on <body>.
    expect(document.activeElement).toBe(app.getByRole("region", { name: "Results" }));
  });

  test("a failed list keeps its filter chips and sort, so the filter can be removed", async () => {
    const app = renderAppAt("/?exploited=true", {
      ...api,
      "/api/advisories": { not: "the contract" },
    });
    expect((await app.findAllByRole("button", { name: "Try again" })).length).toBeGreaterThan(0);
    expect(app.getByRole("button", { name: /^Remove filter / })).toBeTruthy();
    expect(app.getByRole("combobox", { name: "Sort" })).toBeTruthy();
  });

  test("the phone sheet changes the URL only on Apply", async () => {
    const app = renderAppAt("/?exploited=true", api);
    const open = await app.findByRole("button", { name: "Filters (1)" });
    fireEvent.click(open);
    let sheet = await app.findByRole("dialog", { name: "Filters" });
    fireEvent.click(within(sheet).getByRole("button", { name: /^Critical/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Close filters" }));
    await waitFor(() => expect(app.queryByRole("dialog")).toBeNull());
    expect(app.router.state.location.search).toEqual({ exploited: true });

    fireEvent.click(open);
    sheet = await app.findByRole("dialog", { name: "Filters" });
    const critical = within(sheet).getByRole("button", { name: /^Critical/ });
    expect(critical.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(critical);
    fireEvent.click(within(sheet).getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(app.router.state.location.search).toEqual({ exploited: true, severity: "critical" }),
    );
  });
});

describe("header, footer and filter panel", () => {
  test("the dark header names each section in order, with search beside it", async () => {
    const app = renderAppAt("/", api);
    const nav = await app.findByRole("navigation", { name: "Main" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual([
      "Advisories",
      "Exploited",
      "Products",
      "Vendors",
      "Categories",
      "Threats",
      "News",
      "Following",
    ]);
    expect(within(nav).getByRole("link", { name: "Threats" }).getAttribute("href")).toBe(
      "/threat-profiles",
    );
    expect(
      within(nav.closest("header") as HTMLElement).getByRole("searchbox", { name: "Search" }),
    ).toBeTruthy();
  });

  test("the header search is a plain field: it shows what is typed and Enter opens /search", async () => {
    const app = renderAppAt("/about", api);
    const header = (await app.findByRole("navigation", { name: "Main" })).closest("header");
    const box = within(header as HTMLElement).getByRole("searchbox", { name: "Search" });
    typeInto(box, "  wordpress ");
    expect((box as HTMLInputElement).value).toBe("  wordpress ");
    expect(app.queryByRole("dialog")).toBeNull();
    fireEvent.submit(box.closest("form") as HTMLFormElement);
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/search"));
    expect(app.router.state.location.search).toEqual({ q: "wordpress" });
  });

  test("the footer links About, data sources, suggestions, ecosystems, threat profiles, privacy, terms and the source code", async () => {
    const app = renderAppAt("/", api);
    const nav = await app.findByRole("navigation", { name: "Footer" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual([
      "About",
      "Data sources and status",
      "Suggest a product",
      "Package ecosystems",
      "Threat profiles",
      "Privacy",
      "Terms of use",
      "Source code",
    ]);
    // The NVD notice lives on /about and /terms only.
    expect(app.queryByText(/not endorsed or certified by the NVD/)).toBeNull();
  });

  test("the panel's severity buttons count Advisories, and Reset clears the filters", async () => {
    const app = renderAppAt("/?severity=critical", api);
    const panel = within(await app.findByRole("complementary", { name: "Filters" }));
    const critical = await panel.findByRole("button", { name: /^Critical ?, 1$/ });
    expect(critical.getAttribute("aria-pressed")).toBe("true");
    expect(panel.getByRole("button", { name: /^High ?, 0$/ }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    fireEvent.click(panel.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(app.router.state.location.search).toEqual({}));
  });
});
