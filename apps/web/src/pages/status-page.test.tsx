import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent, waitFor, within } from "@testing-library/react";
import { sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";
import { sourceHealth } from "./status-page.tsx";

keepDomForThisFile();

const NOW = new Date("2026-12-24T12:00:00Z").getTime();
const [nvd] = sourcesWire().items;

test("health follows the /health/sync rule: a day of failing counts most", () => {
  const source = { ...nvd, failingSince: null } as never as Parameters<typeof sourceHealth>[0];
  const at = (over: object) => sourceHealth({ ...source, ...over }, NOW);
  expect(at({ status: "working", lastSuccessAt: new Date(NOW) })).toBe("working");
  expect(at({ status: "working", lastSuccessAt: new Date(NOW), behind: true })).toBe("late");
  expect(at({ status: "failing", failingSince: new Date(NOW - 3_600_000) })).toBe("failing");
  expect(at({ status: "failing", failingSince: new Date(NOW - 25 * 3_600_000) })).toBe(
    "failing-long",
  );
  expect(at({ status: "needs-key" })).toBe("needs-key");
  expect(at({ status: null })).toBe("never");
});

test("lists each data source by the data it gives, with health, last Sync and folded terms", async () => {
  const app = renderAppAt("/status", {
    "/api/sources": sourcesWire(
      [
        { lastError: "secret-ish internal error text" },
        { id: "epss", reportsAdvisories: false, route: "feed", status: "failing" },
        { id: "feed:www.php.net/feed.atom", reportsAdvisories: false, route: "feed" },
      ],
      { healthy: false },
    ),
  });
  for (const group of ["Vulnerability data", "Scores and reference data", "News feeds"]) {
    const region = within(await app.findByRole("region", { name: group }));
    // A header row and one row per data source.
    expect(region.getAllByRole("row")).toHaveLength(2);
  }
  expect(app.getByText("Some data is out of date.")).toBeTruthy();
  expect(app.getByRole("cell", { name: /Failing/ })).toBeTruthy();
  expect(app.getByRole("region", { name: "Failing data sources" })).toBeTruthy();
  expect(app.getAllByText("Terms and credit")).toHaveLength(3);
  const terms = app.getAllByRole("link", { name: /Terms of use/ })[0];
  expect(terms?.getAttribute("href")).toBe("https://nvd.nist.gov/developers/terms-of-use");
  // Error text is for the Admin only.
  expect(app.queryByText(/secret-ish/)).toBeNull();
  expect(app.queryByRole("searchbox", { name: "Filter data sources" })).toBeNull();
});

test("with more than 20 data sources, a filter in the URL narrows the list", async () => {
  const items = Array.from({ length: 21 }, (_, i) => ({
    id: `feed:example${i}.test/feed`,
    reportsAdvisories: false,
    route: "feed" as const,
    attribution: { ...nvd?.attribution, name: `Example ${i}` } as never,
  }));
  const app = renderAppAt("/status", { "/api/sources": sourcesWire(items) });
  const box = await app.findByRole("searchbox", { name: "Filter data sources" });
  typeInto(box, "Example 20");
  await waitFor(() =>
    expect(
      within(app.getByRole("region", { name: "News feeds" })).getAllByRole("row"),
    ).toHaveLength(2),
  );
  expect(app.getByText("Data sources matching the filter: 1").getAttribute("role")).toBe("status");
  expect(app.router.state.location.search).toEqual({ q: "Example 20" });
  typeInto(box, "nothing like it");
  expect(await app.findByText("No data source matches “nothing like it”.")).toBeTruthy();
});

test("Problems shows only the sources that are not working, and the hero counts them", async () => {
  const app = renderAppAt("/status", {
    "/api/sources": sourcesWire([{}, { id: "epss", reportsAdvisories: false, status: "failing" }]),
  });
  expect(
    await app.findByRole("heading", { level: 1, name: "1 of 2 data sources up to date." }),
  ).toBeTruthy();
  fireEvent.click(app.getByRole("button", { name: "Problems: only sources with a problem" }));
  await waitFor(() => expect(app.queryByRole("region", { name: "Vulnerability data" })).toBeNull());
  expect(app.getByRole("region", { name: "Scores and reference data" })).toBeTruthy();
  expect(app.router.state.location.search).toEqual({ show: "problems" });
});
