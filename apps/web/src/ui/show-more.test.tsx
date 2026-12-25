import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent, render } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { ShowMoreList } from "./show-more.tsx";

keepDomForThisFile();

test("a long list shows its first items and a button that opens and closes the rest", () => {
  const items = Array.from({ length: 12 }, (_, i) => `item ${i}`);
  const view = render(
    <ShowMoreList items={items} noun="links">
      {(shown) => (
        <ul>
          {shown.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </ShowMoreList>,
  );
  expect(view.getAllByRole("listitem")).toHaveLength(5);
  const button = view.getByRole("button", { name: "Show all 12 links" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.getElementById(button.getAttribute("aria-controls") ?? "")).toBeTruthy();
  fireEvent.click(button);
  expect(view.getAllByRole("listitem")).toHaveLength(12);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(button.textContent).toBe("Show less");
  view.unmount();
});

test("a list one item over shows it rather than a button", () => {
  const view = render(
    <ShowMoreList items={[1, 2, 3, 4, 5, 6]}>{(shown) => <p>{shown.length}</p>}</ShowMoreList>,
  );
  expect(view.getByText("6")).toBeTruthy();
  expect(view.queryByRole("button")).toBeNull();
  view.unmount();
});
