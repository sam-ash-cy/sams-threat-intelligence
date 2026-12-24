import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent, waitFor } from "@testing-library/react";
import { aBulletin, bulletinListWire } from "../test/api-fixtures.ts";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

const api = { "/api/bulletins": bulletinListWire([aBulletin()]) };

test("the publisher filter and search words go to the API and stay in the URL", async () => {
  const app = renderAppAt("/news?publisher=official&q=patch", api);
  expect(await app.findByRole("button", { name: "Official", pressed: true })).toBeTruthy();
  await waitFor(() => expect(app.requests).toContain("/api/bulletins?q=patch&publisher=official"));

  fireEvent.click(app.getByRole("button", { name: "Official" }));
  typeInto(app.getByLabelText("Search news titles"), "");
  await waitFor(() => expect(app.router.state.location.search).toEqual({}));
});

test("a pause after a space keeps the space in the box", async () => {
  const app = renderAppAt("/news", api);
  const box = (await app.findByLabelText("Search news titles")) as HTMLInputElement;
  typeInto(box, "php ");
  await waitFor(() => expect(app.router.state.location.search).toEqual({ q: "php" }));
  expect(box.value).toBe("php ");
});

test("a filter with no news offers to clear the filters", async () => {
  const app = renderAppAt("/news?publisher=research", { "/api/bulletins": bulletinListWire([]) });
  fireEvent.click(await app.findByRole("button", { name: "Clear the filters" }));
  await waitFor(() => expect(app.router.state.location.search).toEqual({}));
});
