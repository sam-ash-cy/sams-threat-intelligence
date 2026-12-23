import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { fireEvent, waitFor } from "@testing-library/react";
import { advisoryPageWire, sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const api = {
  "/api/advisories/CVE-2026-00001": advisoryPageWire(),
  "/api/sources": sourcesWire(),
};

describe("Advisory page", () => {
  test("shows severity with CVSS version, the Exploited date, Aliases and sections", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    expect(await app.findByRole("heading", { level: 1, name: /Memory corruption/ })).toBeTruthy();
    const crumbs = app.getByRole("navigation", { name: "Breadcrumbs" });
    expect(crumbs.textContent).toMatch(/^Categories \/ PHP \/ CVE-2026-00001$/);
    expect(crumbs.querySelector("[aria-current=page]")?.textContent).toBe("CVE-2026-00001");
    expect(app.getByText("(CVSS 3.1)")).toBeTruthy();
    expect(app.getByText(/added to KEV 2026-12-15/)).toBeTruthy();
    expect(app.getByText("GHSA-2222-3333-4444")).toBeTruthy();
    expect(app.getByText(/>=8.4.0 <8.4.9/)).toBeTruthy();
    for (const link of app.getAllByRole("link", { name: "PHP" })) {
      expect(link.getAttribute("href")).toBe("/products/php");
    }
  });

  test("shows the EPSS estimate with its date, and no data when there is none", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    expect(await app.findByText("4.8%")).toBeTruthy();
    expect(app.getByText(/92.3% of scored CVEs/)).toBeTruthy();
    expect(app.getByText(/Scored 2026-12-18, model v2026.06.15/)).toBeTruthy();
    app.unmount();
    const none = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001": { ...advisoryPageWire(), epss: null },
    });
    expect(await none.findByText("No data.")).toBeTruthy();
  });

  test("never rounds an EPSS estimate to 0% or 100%", async () => {
    const page = advisoryPageWire();
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001": {
        ...page,
        epss: { ...page.epss, score: 0.0002, percentile: 0.99999 },
      },
    });
    expect(await app.findByText("<0.1%")).toBeTruthy();
    expect(app.getByText(/>99.9% of scored CVEs/)).toBeTruthy();
  });

  test("links out safely, and never makes a link of a non-web URL", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    const nvd = await app.findByRole("link", { name: /^NVD/ });
    expect(nvd.getAttribute("rel")).toBe("noopener noreferrer");
    expect(nvd.getAttribute("target")).toBe("_blank");
    expect(app.getByText("javascript:alert(1)").closest("a")).toBeNull();
  });

  test("groups references by type, in order, and leaves out empty groups", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    const references = (await app.findByRole("heading", { name: "References" })).parentElement;
    const groups = [...(references?.querySelectorAll("h3") ?? [])].map((h) => h.textContent);
    expect(groups).toEqual(["Advisory", "Patch", "Other"]);
    expect(
      app.getByRole("link", { name: "https://example.com/fix (opens in a new tab)" }),
    ).toBeTruthy();
  });

  test("an Alias moves the URL to the display ID", async () => {
    const app = renderAppAt("/advisories/GHSA-2222-3333-4444", {
      ...api,
      "/api/advisories/GHSA-2222-3333-4444": advisoryPageWire(),
    });
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe("/advisories/CVE-2026-00001"),
    );
  });

  test("raw source records load when opened and show as escaped text", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001/source-records": {
        items: [
          {
            sourceId: "nvd",
            externalId: "CVE-2026-00001",
            fetchedAt: "2026-12-10T00:00:00.000Z",
            modifiedAt: null,
            payload: { description: "<img src=x onerror=alert(1)>" },
          },
        ],
      },
    });
    const summary = await app.findByText("Raw source records (1)");
    expect(app.requests.some((r) => r.endsWith("/source-records"))).toBe(false);
    const details = summary.closest("details") as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(await app.findByText(/onerror=alert/)).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });

  test("an unknown ID shows Not found", async () => {
    const app = renderAppAt("/advisories/CVE-2026-99999", api);
    expect(await app.findByText("There is no such Advisory.", { exact: false })).toBeTruthy();
  });
});
