import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { PRIVACY_EMAIL } from "@sti/core";
import { within } from "@testing-library/react";
import { sourcesWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";

keepDomForThisFile();

test("the privacy notice gives the record's retention, where data is processed, the rights and the contact", async () => {
  const app = renderAppAt("/privacy", { "/api/sources": sourcesWire() });
  expect(await app.findByRole("heading", { level: 1, name: "Privacy notice" })).toBeTruthy();
  const main = within(app.getByRole("main"));
  expect(main.getByText(/about a minute, or 15 minutes for failed Admin sign-ins/)).toBeTruthy();
  expect(main.getByText(/Germany or Finland/)).toBeTruthy();
  expect(main.getByText(/EU jurisdiction/)).toBeTruthy();
  expect(main.getByRole("heading", { name: "Your rights" })).toBeTruthy();
  expect(main.getByText(/complain to the Information Commissioner's Office/)).toBeTruthy();
  expect(PRIVACY_EMAIL.startsWith("privacy@")).toBe(true);
  for (const link of main.getAllByRole("link", { name: PRIVACY_EMAIL })) {
    expect(link.getAttribute("href")).toBe(`mailto:${PRIVACY_EMAIL}`);
  }
  const footer = within(app.getByRole("navigation", { name: "Footer" }));
  expect(footer.getByRole("link", { name: "Privacy" }).getAttribute("aria-current")).toBe("page");
  expect(document.title).toBe("Privacy notice | Threat Intel");
});

test("the terms say the data is given as it is, is not advice, and English law applies", async () => {
  const app = renderAppAt("/terms", { "/api/sources": sourcesWire() });
  expect(await app.findByRole("heading", { level: 1, name: "Terms of use" })).toBeTruthy();
  const main = within(app.getByRole("main"));
  expect(main.getByText(/no warranty that it is complete, correct or current/)).toBeTruthy();
  expect(main.getByRole("heading", { name: "Not security advice" })).toBeTruthy();
  expect(main.getByText(/law of England and Wales/)).toBeTruthy();
  expect(main.getByRole("link", { name: "privacy notice" }).getAttribute("href")).toBe("/privacy");
  const footer = within(app.getByRole("navigation", { name: "Footer" }));
  expect(footer.getByRole("link", { name: "Terms of use" }).getAttribute("aria-current")).toBe(
    "page",
  );
});
