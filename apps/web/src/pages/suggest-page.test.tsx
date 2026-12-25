import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent, waitFor } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

function recordPosts() {
  const posts: unknown[] = [];
  const inner = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") posts.push(JSON.parse(String(init.body)));
    return inner(input, init);
  }) as typeof fetch;
  return posts;
}

test("sends a new Product Suggestion with the empty spam trap, asking nothing personal", async () => {
  const app = renderAppAt("/suggest", { "/api/suggestions": { result: "received" } });
  const posts = recordPosts();
  typeInto(await app.findByLabelText("Product name"), "Acme Router");
  typeInto(app.getByLabelText("Details (optional)"), "https://acme.example.com");
  expect(app.container.querySelector('input[type="email"]')).toBeNull();
  fireEvent.click(app.getByRole("button", { name: "Send suggestion" }));
  expect(await app.findByText("Thank you. The Admin will review your Suggestion.")).toBeTruthy();
  expect(posts).toEqual([
    {
      kind: "product",
      productName: "Acme Router",
      details: "https://acme.example.com",
      website: "",
    },
  ]);
});

test("a correction needs the tracked Product's slug; a tracked Product is linked", async () => {
  const app = renderAppAt("/suggest", {
    "/api/suggestions": { result: "already-tracked", productSlug: "nginx" },
  });
  const posts = recordPosts();
  fireEvent.click(await app.findByRole("button", { name: "Fix an existing one" }));
  fireEvent.change(app.getByLabelText("What needs fixing?"), {
    target: { value: "correction" },
  });
  typeInto(app.getByLabelText("Product name"), "nginx");
  typeInto(app.getByLabelText(/Product slug/), "Not a slug");
  fireEvent.click(app.getByRole("button", { name: "Send suggestion" }));
  expect(await app.findByText(/its slug/)).toBeTruthy();
  expect(posts).toEqual([]);

  typeInto(app.getByLabelText(/Product slug/), "nginx");
  fireEvent.click(app.getByRole("button", { name: "Send suggestion" }));
  const link = await app.findByRole("link", { name: "see its page" });
  expect(link.getAttribute("href")).toBe("/products/nginx");
  await waitFor(() => expect(posts).toHaveLength(1));
});
