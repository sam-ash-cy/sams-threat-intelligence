import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { waitFor, within } from "@testing-library/react";
import { advisoryListWire, anAdvisorySummary } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

const none = { critical: 0, high: 0, medium: 0, low: 0, unscored: 0 };
const ecosystems = {
  items: [
    {
      name: "npm",
      advisoryCount: 12,
      exploitedCount: 1,
      packageCount: 9,
      newestAt: "2026-12-01T00:00:00.000Z",
      bySeverity: { ...none, critical: 2, high: 10 },
    },
    {
      name: "crates.io",
      advisoryCount: 3,
      exploitedCount: 0,
      packageCount: 2,
      newestAt: null,
      bySeverity: { ...none, low: 3 },
    },
  ],
};
const packages = {
  items: [
    {
      name: "lodash",
      advisoryCount: 2,
      bySeverity: { ...none, critical: 2 },
      newestAt: "2026-12-01T00:00:00.000Z",
    },
    { name: "@scope/pad", advisoryCount: 1, bySeverity: { ...none, high: 1 }, newestAt: null },
  ],
  total: 2,
};

test("the ecosystems list links each ecosystem with its language and counts", async () => {
  const app = renderAppAt("/ecosystems", { "/api/ecosystems": ecosystems });
  const npm = await app.findByRole("link", { name: "npm" }, { timeout: 5000 });
  expect(npm.getAttribute("href")).toBe("/ecosystems/npm");
  expect(app.getByRole("link", { name: "crates.io" }).getAttribute("href")).toBe(
    "/ecosystems/crates.io",
  );
  const row = npm.closest("tr") as HTMLElement;
  expect(row.textContent).toContain("JavaScript");
  expect(row.textContent).toContain("9");
  expect(within(row).getByRole("list", { name: "Advisories of npm by severity" })).toBeTruthy();
});

test("the search narrows the list and goes into the URL", async () => {
  const app = renderAppAt("/ecosystems", { "/api/ecosystems": ecosystems });
  typeInto(
    await app.findByRole("searchbox", { name: "Filter ecosystems by name or language" }),
    "crate",
  );
  await waitFor(() => expect(app.router.state.location.search).toEqual({ q: "crate" }));
  expect(app.queryByRole("link", { name: "npm" })).toBeNull();
});

test("an empty list says where ecosystems come from", async () => {
  const app = renderAppAt("/ecosystems", { "/api/ecosystems": { items: [] } });
  expect(await app.findByText(/OSV and GitHub/)).toBeTruthy();
});

test("an ecosystem page lists its packages, each opening its advisories", async () => {
  const app = renderAppAt("/ecosystems/npm", {
    "/api/ecosystems": ecosystems,
    "/api/ecosystems/npm/packages": packages,
  });
  expect(await app.findByRole("heading", { level: 1, name: "npm advisories" })).toBeTruthy();
  const lodash = await app.findByRole("link", { name: "lodash" });
  expect(lodash.getAttribute("href")).toBe("/ecosystems/npm?tab=advisories&package=lodash");
  expect(app.getByRole("link", { name: /Feed/ }).getAttribute("href")).toBe(
    "/feeds/ecosystems/npm.atom",
  );
  typeInto(app.getByRole("searchbox", { name: "Filter npm packages by name" }), "scope");
  await waitFor(() => expect(app.queryByRole("link", { name: "lodash" })).toBeNull());
  expect(app.getByRole("link", { name: "@scope/pad" })).toBeTruthy();
});

test("a package missing from a capped list links to its advisories, not a dead end", async () => {
  const app = renderAppAt("/ecosystems/npm", {
    "/api/ecosystems": ecosystems,
    "/api/ecosystems/npm/packages": { ...packages, total: 900 },
  });
  typeInto(await app.findByRole("searchbox", { name: "Filter npm packages by name" }), "express");
  const link = await app.findByRole("link", { name: "Show advisories naming “express”" });
  expect(link.getAttribute("href")).toBe("/ecosystems/npm?tab=advisories&package=express");
  expect(app.queryByText(/No package is called/)).toBeNull();
});

test("the advisories tab asks for one package's advisories, keeping filters in the URL", async () => {
  const app = renderAppAt("/ecosystems/PyPI?tab=advisories&package=django&severity=critical", {
    "/api/ecosystems": ecosystems,
    "/api/ecosystems/PyPI/packages": { items: [], total: 0 },
    "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  });
  await app.findAllByRole("link", { name: /CVE-/ });
  expect(
    app.requests.some(
      (r) =>
        r.includes("ecosystem=PyPI") &&
        r.includes("package=django") &&
        r.includes("severity=critical"),
    ),
  ).toBe(true);
  expect(app.getByText(/Only advisories naming/).textContent).toContain("django");
});

test("a name that is not an ecosystem is not found, with no request", async () => {
  const app = renderAppAt("/ecosystems/pypi", {});
  expect(await app.findByRole("heading", { level: 1, name: "This page isn't here." })).toBeTruthy();
  expect(app.requests.some((r) => r.startsWith("/api/advisories"))).toBe(false);
});
