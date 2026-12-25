import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { act, fireEvent, render, within } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { dismissToast, showToast, ToastStack } from "./toast.tsx";

keepDomForThisFile();

test("toasts sit in one polite live region, at most three, each with a Dismiss button", () => {
  const view = render(<ToastStack />);
  const region = view.getByRole("region", { name: "Notifications" });
  expect(region.getAttribute("aria-live")).toBe("polite");
  act(() => {
    for (const n of [1, 2, 3, 4]) showToast(`Saved ${n}.`);
  });
  expect(within(region).queryByText("Saved 1.")).toBeNull();
  expect(within(region).getAllByRole("button", { name: "Dismiss" })).toHaveLength(3);
  fireEvent.click(within(region).getAllByRole("button", { name: "Dismiss" })[0] as HTMLElement);
  expect(within(region).queryByText("Saved 2.")).toBeNull();
  expect(within(region).getByText("Saved 4.")).toBeTruthy();
  act(() => {
    for (const n of [3, 4]) dismissToast(n);
  });
  view.unmount();
});
