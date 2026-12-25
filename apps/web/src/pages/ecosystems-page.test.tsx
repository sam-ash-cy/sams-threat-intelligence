import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { advisoryListWire, anAdvisorySummary } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

test("the ecosystems list links each ecosystem with its counts", async () => {
  const app = renderAppAt("/ecosystems", {
    "/api/ecosystems": {
      items: [
        { name: "npm", advisoryCount: 12, exploitedCount: 1 },
        { name: "crates.io", advisoryCount: 3, exploitedCount: 0 },
      ],
    },
  });
  const npm = await app.findByRole("link", { name: "npm" });
  expect(npm.getAttribute("href")).toBe("/ecosystems/npm");
  expect(app.getByRole("link", { name: "crates.io" }).getAttribute("href")).toBe(
    "/ecosystems/crates.io",
  );
  expect(npm.closest("tr")?.textContent).toContain("12");
});

test("an empty list says where ecosystems come from", async () => {
  const app = renderAppAt("/ecosystems", { "/api/ecosystems": { items: [] } });
  expect(await app.findByText(/OSV/)).toBeTruthy();
});

test("an ecosystem page lists its advisories, keeping filters in the URL", async () => {
  const app = renderAppAt("/ecosystems/PyPI?severity=critical", {
    "/api/advisories": advisoryListWire([anAdvisorySummary()]),
  });
  expect(await app.findByRole("heading", { level: 1, name: "PyPI advisories" })).toBeTruthy();
  await app.findAllByRole("link", { name: /CVE-/ });
  expect(
    app.requests.some((r) => r.includes("ecosystem=PyPI") && r.includes("severity=critical")),
  ).toBe(true);
});

test("a name that is not an ecosystem is not found, with no request", async () => {
  const app = renderAppAt("/ecosystems/pypi", {});
  expect(await app.findByRole("heading", { level: 1, name: "This page isn't here." })).toBeTruthy();
  expect(app.requests.some((r) => r.startsWith("/api/advisories"))).toBe(false);
});
