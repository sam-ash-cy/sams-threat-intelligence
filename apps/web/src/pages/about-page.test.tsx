import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { within } from "@testing-library/react";
import { sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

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
