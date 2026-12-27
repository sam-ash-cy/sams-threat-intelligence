import "../test/register-dom.ts";
import { describe, expect, test } from "bun:test";
import { fireEvent, waitFor } from "@testing-library/react";
import {
  aBulletin,
  advisoryPageWire,
  bulletinListWire,
  sourcesWire,
} from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

const api = {
  "/api/advisories/CVE-2026-00001": advisoryPageWire(),
  "/api/sources": sourcesWire(),
};

describe("Advisory page", () => {
  test("gathers the Bulletins naming its Aliases, each with its publisher label", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/bulletins": bulletinListWire([
        aBulletin({
          title: "Researchers explain CVE-2026-00001",
          product: null,
          source: {
            id: "feed:research.example.org/feed",
            name: "Example Labs",
            publisherKind: "research",
          },
        }),
      ]),
    });
    expect(await app.findByText("Researchers explain CVE-2026-00001")).toBeTruthy();
    expect(app.getByText("Reported by Example Labs")).toBeTruthy();
    expect(app.requests).toContain("/api/bulletins?advisory=CVE-2026-00001&limit=5");
  });

  test("shows severity with CVSS version, the Exploited date, Aliases and sections", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    expect(await app.findByRole("heading", { level: 1, name: /Memory corruption/ })).toBeTruthy();
    const crumbs = app.getByRole("navigation", { name: "Breadcrumbs" });
    expect(crumbs.textContent).toMatch(/^Advisories \/ PHP \/ CVE-2026-00001$/);
    expect(crumbs.querySelector("[aria-current=page]")?.textContent).toBe("CVE-2026-00001");
    expect(app.getByText("(CVSS 3.1)")).toBeTruthy();
    const answer = app.getByRole("region", { name: "In short" });
    expect(answer.textContent).toContain("since 2026-12-15, when CISA added it");
    expect(app.getByText("GHSA-2222-3333-4444")).toBeTruthy();
    expect(answer.textContent).toContain("scored by NVD");
    expect(answer.textContent).toContain("Fixed in8.4.9");
    expect(answer.textContent).toContain("PHP exact match");
    const row = app.getByRole("rowheader", { name: "package Packagist/php/php-src" }).closest("tr");
    // The fixture's OSV record has no attribution, so its Source ID stands in for the name.
    expect(row?.textContent).toBe("package Packagist/php/php-src>= 8.4.0, < 8.4.98.4.9osv");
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

  test("shows weaknesses, vector, SSVC and ransomware use, each under its own label", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    const card = (await app.findByRole("heading", { name: "Weaknesses and exploitation" }))
      .parentElement as HTMLElement;
    expect(card.textContent).toContain("Out-of-bounds Write from cve-list, NVD, CISA Vulnrichment");
    expect(
      app.getByRole("link", { name: "CWE-787 (opens in a new tab)" }).getAttribute("href"),
    ).toBe("https://cwe.mitre.org/data/definitions/787.html");
    expect(card.textContent).toContain("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H");
    expect(card.textContent).toContain(
      "Exploitation: activeAutomatable: yesTechnical impact: totalAssessed 2026-12-03",
    );
    expect(card.textContent).toContain("Known ransomware use (CISA KEV)Known");
  });

  test("lists each CWE's CAPEC attack patterns with MITRE links", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    expect(await app.findByText("1 CAPEC attack pattern")).toBeTruthy();
    expect(
      app.getByRole("link", { name: "CAPEC-100 (opens in a new tab)" }).getAttribute("href"),
    ).toBe("https://capec.mitre.org/data/definitions/100.html");
    expect(app.getByText("Overflow Buffers")).toBeTruthy();
  });

  test("shows vendor fixes grouped by kind, with products and Source, only when there are some", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001": advisoryPageWire({
        remediations: [
          {
            sourceId: "nvd",
            kind: "mitigation",
            details: "Block port 80.",
            url: null,
            products: [],
          },
          {
            sourceId: "nvd",
            kind: "vendor-fix",
            details: "Update to V2.0 <b>now</b>",
            url: "https://vendor.test/fix",
            products: ["Router A", "Router B", "Router C", "Router D"],
          },
        ],
      }),
    });
    const panel = (await app.findByRole("heading", { name: "Vendor fixes" }))
      .parentElement as HTMLElement;
    const groups = [...panel.querySelectorAll("h3")].map((h) => h.textContent);
    expect(groups).toEqual(["Vendor fix", "Mitigation"]);
    expect(panel.textContent).toContain("Update to V2.0 <b>now</b>");
    expect(panel.querySelector("b")).toBeNull();
    expect(panel.textContent).toContain("For 4 products");
    expect(panel.textContent).toContain("From NVD");
    expect(
      app.getByRole("link", { name: "https://vendor.test/fix (opens in a new tab)" }),
    ).toBeTruthy();
    app.unmount();
    const none = renderAppAt("/advisories/CVE-2026-00001", api);
    await none.findByRole("heading", { level: 1 });
    expect(none.queryByRole("heading", { name: "Vendor fixes" })).toBeNull();
  });

  test("with no fixed version stated, the answer says so and points to a vendor fix", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001": advisoryPageWire({
        exploitedAt: null,
        scores: [],
        affected: [],
        remediations: [
          { sourceId: "nvd", kind: "vendor-fix", details: "Update.", url: null, products: [] },
        ],
      }),
    });
    const answer = await app.findByRole("region", { name: "In short" });
    expect(answer.textContent).toContain("No Source gave a CVSS score.");
    expect(answer.textContent).toContain("Not known to be exploited");
    expect(answer.textContent).toContain("No fixed version stated. The vendor gives a fix");
    expect(app.getByText("No Source published version ranges.")).toBeTruthy();
  });

  test("an Admin's zero-day label shows with its proof link", async () => {
    const proofUrl = "https://vendor.example.com/psirt/1";
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001": advisoryPageWire({
        zeroDay: { proofUrl, statedBy: "Vendor", statedOn: "2026-12-20" },
      }),
    });
    const link = await app.findByRole("link", {
      name: /Vendor stated on 2026-12-20/,
    });
    expect(link.getAttribute("href")).toBe(proofUrl);
  });

  test("the hero gives the score, Exploited and fix tiles and the key actions", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", api);
    const tiles = await app.findByRole("list", { name: "At a glance" });
    expect(tiles.textContent).toContain("CVSS 3.1");
    expect(tiles.textContent).toContain("since 2026-12-15");
    expect(tiles.textContent).toContain("fixed in 8.4.9");
    expect(app.getByRole("button", { name: "Copy IDs" })).toBeTruthy();
    expect(app.getByRole("button", { name: /Follow PHP/ })).toBeTruthy();
    expect(app.getByRole("link", { name: "Report a problem" }).getAttribute("href")).toBe(
      "/suggest",
    );
  });

  test("sections come in the Advisory page order", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001": advisoryPageWire({
        remediations: [
          { sourceId: "nvd", kind: "workaround", details: "Turn it off.", url: null, products: [] },
        ],
      }),
    });
    await app.findByRole("heading", { level: 1 });
    expect(app.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "In short",
      "Versions",
      "Description",
      "Vendor fixes",
      "Timeline",
      "Sources",
      "News",
      "References",
      "Likelihood of exploitation (estimate)",
      "Weaknesses and exploitation",
      "Also known as",
      "Wrong product or details?",
    ]);
  });

  test("missing enrichment says no data, never zero", async () => {
    const app = renderAppAt("/advisories/CVE-2026-00001", {
      ...api,
      "/api/advisories/CVE-2026-00001": advisoryPageWire({
        weaknesses: [],
        cvssVector: null,
        ssvc: null,
        exploitedAt: null,
        knownRansomwareUse: null,
      }),
    });
    const card = (await app.findByRole("heading", { name: "Weaknesses and exploitation" }))
      .parentElement as HTMLElement;
    expect(card.textContent).toBe(
      "Weaknesses and exploitationWeaknesses (CWE)No dataCVSS vectorNo dataCISA SSVCNo data",
    );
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
