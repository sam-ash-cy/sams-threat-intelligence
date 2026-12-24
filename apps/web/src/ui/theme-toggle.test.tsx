import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent, render } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { applyRememberedTheme, ThemeToggle } from "./theme-toggle.tsx";

keepDomForThisFile();

test("the theme toggle is a labelled button that remembers the choice", () => {
  const view = render(<ThemeToggle />);
  const button = view.getByRole("button", { name: /Switch to (dark|light) theme/ });
  const next = button.getAttribute("aria-label")?.includes("dark") ? "dark" : "light";
  fireEvent.click(button);
  expect(document.documentElement.dataset["theme"]).toBe(next);
  delete document.documentElement.dataset["theme"];
  applyRememberedTheme();
  expect(document.documentElement.dataset["theme"]).toBe(next);
});

test("switching back to the system's theme forgets the choice", () => {
  delete document.documentElement.dataset["theme"];
  localStorage.removeItem("sti.theme");
  const view = render(<ThemeToggle />);
  const button = view.getAllByRole("button", { name: /Switch to (dark|light) theme/ }).at(-1);
  if (button === undefined) throw new Error("no toggle");
  fireEvent.click(button);
  expect(localStorage.getItem("sti.theme")).not.toBeNull();
  fireEvent.click(button);
  expect(document.documentElement.dataset["theme"]).toBeUndefined();
  expect(localStorage.getItem("sti.theme")).toBeNull();
});
