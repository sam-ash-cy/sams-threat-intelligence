import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { waitFor, within } from "@testing-library/react";
import { sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

test("About lists every Source with its terms, and the NVD notice", async () => {
  const app = renderAppAt("/about", { "/api/sources": sourcesWire() });
  const terms = await app.findByRole("link", { name: /Terms of use/ });
  expect(terms.getAttribute("href")).toBe("https://nvd.nist.gov/developers/terms-of-use");
  expect(terms.getAttribute("rel")).toBe("noopener noreferrer");
  expect(app.getByRole("heading", { name: "NVD notice" })).toBeTruthy();
  expect(app.getByText(/Terms: needs review on 2026-12-20/)).toBeTruthy();
  const header = within(app.getByRole("navigation", { name: "Main" }));
  expect(header.getByRole("link", { name: "About" }).getAttribute("aria-current")).toBe("page");
});

test("Sources are grouped by the data they give, with their route and unknown terms", async () => {
  const app = renderAppAt("/about", {
    "/api/sources": sourcesWire([
      {},
      { id: "epss", reportsAdvisories: false, route: "feed" },
      { id: "feed:www.php.net/feed.atom", reportsAdvisories: false, route: "feed" },
    ]),
  });
  for (const group of [
    "Advisory Sources",
    "Enrichment and reference Sources",
    "Feeds (Bulletins)",
  ]) {
    const region = within(await app.findByRole("region", { name: group }));
    expect(region.getAllByRole("listitem")).toHaveLength(1);
  }
  expect(app.getByText(/Route: Keyed API/)).toBeTruthy();
  expect(app.getAllByText(/Licence: not recorded/)).toHaveLength(3);
  expect(app.getByRole("heading", { name: "Coverage" })).toBeTruthy();
  expect(app.queryByRole("searchbox", { name: "Filter Sources" })).toBeNull();
});

test("with more than 20 Sources, a filter narrows the directory", async () => {
  const items = Array.from({ length: 21 }, (_, i) => ({
    id: `feed:example${i}.test/feed`,
    reportsAdvisories: false,
    route: "feed" as const,
  }));
  const app = renderAppAt("/about", { "/api/sources": sourcesWire(items) });
  const box = await app.findByRole("searchbox", { name: "Filter Sources" });
  typeInto(box, "example20");
  const list = within(app.getByRole("region", { name: "Feeds (Bulletins)" }));
  expect(list.getAllByRole("listitem")).toHaveLength(1);
  expect(app.getByText("Sources matching the filter: 1").getAttribute("role")).toBe("status");
  typeInto(box, "nothing like it");
  expect(app.getByText("No Source matches “nothing like it”.")).toBeTruthy();
});

test("each page names the tab as the server's head does (ADR-0068)", async () => {
  document.title = "WordPress by Automattic | Threat Intel";
  const app = renderAppAt("/about", { "/api/sources": sourcesWire() });
  await app.findByRole("link", { name: /Terms of use/ });
  expect(document.title).toBe("About | Threat Intel");
  await app.router.navigate({ to: "/search" });
  await waitFor(() => expect(document.title).toBe("Search | Threat Intel"));
});
