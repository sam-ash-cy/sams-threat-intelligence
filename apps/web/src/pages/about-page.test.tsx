import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { waitFor, within } from "@testing-library/react";
import { sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

test("About gives the method, who runs the site, the NVD notice and a link to the status page", async () => {
  const app = renderAppAt("/about", { "/api/sources": sourcesWire() });
  expect(await app.findByRole("heading", { name: "How matching works" })).toBeTruthy();
  expect(app.getAllByText(/not endorsed or certified by the NVD/)).toHaveLength(1);
  expect(app.getByText(/not affiliated with, endorsed by or sponsored by/)).toBeTruthy();
  const main = within(app.getByRole("main"));
  expect(main.getByRole("link", { name: "data sources and status" }).getAttribute("href")).toBe(
    "/status",
  );
  expect(main.getByRole("link", { name: "Suggest a product" }).getAttribute("href")).toBe(
    "/suggest",
  );
  const footer = within(app.getByRole("navigation", { name: "Footer" }));
  expect(footer.getByRole("link", { name: "About" }).getAttribute("aria-current")).toBe("page");
  expect(footer.getByRole("link", { name: "Source code" }).getAttribute("href")).toBe(
    "https://github.com/sam-ash-cy/sams-threat-intelligence",
  );
});

test("each page names the tab as the server's head does", async () => {
  document.title = "WordPress by Automattic | Threat Intel";
  const app = renderAppAt("/about", { "/api/sources": sourcesWire() });
  await app.findByRole("heading", { name: "How matching works" });
  expect(document.title).toBe("About | Threat Intel");
  await app.router.navigate({ to: "/search" });
  await waitFor(() => expect(document.title).toBe("Search | Threat Intel"));
});
