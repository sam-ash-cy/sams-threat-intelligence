import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent } from "@testing-library/react";
import { keepDomForThisFile } from "../test/keep-dom-for-this-file.ts";
import { renderAppAt } from "../test/render-app-at.tsx";
import { typeInto } from "../test/type-into.ts";

keepDomForThisFile();

const refused = (status: number, code: string) =>
  Response.json({ error: { code, message: "x" } }, { status });
const TOKEN = "t".repeat(43);

/** Records each request's method and headers, on top of renderAppAt's fake API. */
function recordInits() {
  const inits: { path: string; init: RequestInit | undefined }[] = [];
  const inner = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    inits.push({ path: String(input), init });
    return inner(input, init);
  }) as typeof fetch;
  return inits;
}

async function signInWith(app: ReturnType<typeof renderAppAt>, password: string) {
  const box = await app.findByLabelText("Password");
  expect(box.getAttribute("type")).toBe("password");
  typeInto(box, password);
  fireEvent.click(app.getByRole("button", { name: "Sign in" }));
}

test("signs in with the password, then signs out with the CSRF token", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": refused(401, "unauthorized"),
    "/api/admin/login": { csrfToken: TOKEN },
    "/api/admin/logout": new Response(null, { status: 204 }),
  });
  const inits = recordInits();
  await signInWith(app, "correct horse");
  expect(await app.findByRole("heading", { name: "Admin" })).toBeTruthy();
  const login = inits.find((r) => r.path === "/api/admin/login")?.init;
  expect(login?.method).toBe("POST");
  expect(login?.body).toBe(JSON.stringify({ password: "correct horse" }));

  fireEvent.click(app.getByRole("button", { name: "Sign out" }));
  expect(await app.findByRole("heading", { name: "Admin sign-in" })).toBeTruthy();
  const logout = inits.find((r) => r.path === "/api/admin/logout")?.init;
  expect(new Headers(logout?.headers).get("x-csrf-token")).toBe(TOKEN);
});

test("says when the password is wrong, and when to try again after too many", async () => {
  const wrong = renderAppAt("/admin", {
    "/api/admin/session": refused(401, "unauthorized"),
    "/api/admin/login": refused(401, "unauthorized"),
  });
  await signInWith(wrong, "nope");
  expect((await wrong.findByRole("alert")).textContent).toBe("That password is not right.");
  wrong.unmount();

  const locked = renderAppAt("/admin", {
    "/api/admin/session": refused(401, "unauthorized"),
    "/api/admin/login": new Response(JSON.stringify({ error: { code: "rate-limited" } }), {
      status: 429,
      headers: { "retry-after": "60" },
    }),
  });
  await signInWith(locked, "nope");
  expect((await locked.findByRole("alert")).textContent).toBe(
    "Too many requests, try again in 60 seconds.",
  );
});

test("a signed-in Admin goes straight to the Admin area", async () => {
  const app = renderAppAt("/admin", { "/api/admin/session": { csrfToken: TOKEN } });
  expect(await app.findByText("You are signed in as the Admin.")).toBeTruthy();
});

test("a failed sign-out says so and keeps the Admin area", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/logout": refused(403, "forbidden"),
  });
  fireEvent.click(await app.findByRole("button", { name: "Sign out" }));
  expect(await app.findByText(/Could not sign out/)).toBeTruthy();
  expect(app.getByRole("heading", { name: "Admin" })).toBeTruthy();
  expect(app.queryByRole("heading", { name: "Admin sign-in" })).toBeNull();
});

test("the Admin confirms a possible Match and starts a Sync, each with the CSRF token", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/matches": {
      items: [
        {
          advisoryDisplayId: "CVE-2026-1",
          advisoryTitle: "XSS in a page builder",
          productSlug: "page-builders",
          productName: "Page builders",
          matchedAt: "2026-12-19T12:00:00.000Z",
        },
      ],
    },
    "/api/admin/sources": {
      items: [
        {
          id: "osv",
          route: "aggregator",
          status: "failing",
          lastAttemptAt: "2026-12-19T12:00:00.000Z",
          lastSuccessAt: null,
          lastError: "osv.dev answered 503",
          failingSince: "2026-12-19T11:00:00.000Z",
          syncing: false,
        },
      ],
    },
    "/api/admin/sources/osv/sync": { result: "started" },
    "/api/admin/audit": { items: [] },
  });
  const inits = recordInits();
  expect(await app.findByText("osv.dev answered 503")).toBeTruthy();
  expect(app.getByText(/failing since/)).toBeTruthy();
  expect(app.getByText("No Admin changes yet.")).toBeTruthy();

  fireEvent.click(await app.findByRole("button", { name: "Confirm CVE-2026-1 and Page builders" }));
  fireEvent.click(app.getByRole("button", { name: "Sync osv now" }));
  expect((await app.findByRole("status")).textContent).toContain("Sync of osv started");

  const decision = inits.find(
    (r) => r.path === "/api/admin/review/matches" && r.init?.method === "POST",
  )?.init;
  expect(new Headers(decision?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(decision?.body))).toEqual({
    advisoryDisplayId: "CVE-2026-1",
    productSlug: "page-builders",
    decision: "confirmed",
  });
  const sync = inits.find((r) => r.path === "/api/admin/sources/osv/sync")?.init;
  expect(sync?.method).toBe("POST");
  expect(new Headers(sync?.headers).get("x-csrf-token")).toBe(TOKEN);
});
