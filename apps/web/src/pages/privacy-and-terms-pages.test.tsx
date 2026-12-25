import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { PRIVACY_EMAIL } from "@sti/core";
import { within } from "@testing-library/react";
import { sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

test("the privacy notice follows the ICO's order, gives the record's retention and the contact", async () => {
  const app = renderAppAt("/privacy", { "/api/sources": sourcesWire() });
  expect(await app.findByRole("heading", { level: 1, name: "Privacy notice" })).toBeTruthy();
  const main = within(app.getByRole("main"));
  expect(main.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "Who we are",
    "What we collect and why",
    "How long we keep it",
    "Who we share it with",
    "International transfers",
    "Your rights",
    "How to complain",
    "Contact us",
  ]);
  expect(main.getByText(/about a minute, at most 15 minutes/)).toBeTruthy();
  expect(main.getByText(/Germany or Finland/)).toBeTruthy();
  expect(main.getByText(/complain to the Information Commissioner's Office/)).toBeTruthy();
  expect(main.queryByText(/admin/i)).toBeNull();
  expect(PRIVACY_EMAIL.startsWith("privacy@")).toBe(true);
  for (const link of main.getAllByRole("link", { name: PRIVACY_EMAIL })) {
    expect(link.getAttribute("href")).toBe(`mailto:${PRIVACY_EMAIL}`);
  }
  const footer = within(app.getByRole("navigation", { name: "Footer" }));
  expect(footer.getByRole("link", { name: "Privacy" }).getAttribute("aria-current")).toBe("page");
  expect(document.title).toBe("Privacy notice | Threat Intel");
});

test("the privacy contact comes from the server's meta tag when there is one", async () => {
  const meta = document.createElement("meta");
  meta.name = "privacy-contact";
  meta.content = "data@example.org";
  document.head.append(meta);
  try {
    const app = renderAppAt("/privacy", { "/api/sources": sourcesWire() });
    await app.findByRole("heading", { level: 1, name: "Privacy notice" });
    const links = within(app.getByRole("main")).getAllByRole("link", { name: /data@example.org/ });
    expect(links.length).toBeGreaterThan(1);
    expect(links[0]?.getAttribute("href")).toBe("mailto:data@example.org");
  } finally {
    meta.remove();
  }
});

test("the terms say the data is given as it is, is not advice, and English law applies", async () => {
  const app = renderAppAt("/terms", { "/api/sources": sourcesWire() });
  expect(await app.findByRole("heading", { level: 1, name: "Terms of use" })).toBeTruthy();
  const main = within(app.getByRole("main"));
  expect(main.getByText(/no warranty that\s+they are complete, correct or current/)).toBeTruthy();
  expect(main.getByRole("heading", { name: "Not security advice" })).toBeTruthy();
  expect(main.getByText(/death or personal injury caused\s+by negligence/)).toBeTruthy();
  expect(main.getByText(/not endorsed or certified by the NVD/)).toBeTruthy();
  expect(main.getByRole("link", { name: "MISP galaxy" })).toBeTruthy();
  expect(main.getByText(/governed by the law of England and Wales/)).toBeTruthy();
  expect(main.getByRole("link", { name: "privacy notice" }).getAttribute("href")).toBe("/privacy");
  const footer = within(app.getByRole("navigation", { name: "Footer" }));
  expect(footer.getByRole("link", { name: "Terms of use" }).getAttribute("aria-current")).toBe(
    "page",
  );
});
