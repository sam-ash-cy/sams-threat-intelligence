import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { render, waitFor } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { Disclosure } from "./disclosure.tsx";

keepDomForThisFile();

test("a lazy Disclosure draws its content only once opened, and keeps it when shut", async () => {
  const view = render(
    <Disclosure summary="Raw records" lazy>
      loaded
    </Disclosure>,
  );
  const box = view.container.querySelector("details") as HTMLDetailsElement;
  expect(view.queryByText("loaded")).toBeNull();
  box.open = true;
  box.dispatchEvent(new Event("toggle"));
  await waitFor(() => expect(view.queryByText("loaded")).not.toBeNull());
  box.open = false;
  box.dispatchEvent(new Event("toggle"));
  expect(view.queryByText("loaded")).not.toBeNull();
});
