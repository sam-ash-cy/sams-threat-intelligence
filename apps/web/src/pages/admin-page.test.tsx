import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent, waitFor } from "@testing-library/react";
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
          terms: {
            credit: "OSV",
            store: "full",
            display: "full",
            redistribute: "allowed",
            commercial: "allowed",
            reviewedAt: "2026-12-20",
            review: "needs-review",
            caveats: "",
          },
        },
      ],
    },
    "/api/admin/sources/osv/sync": { result: "started" },
    "/api/admin/audit": { items: [] },
  });
  const inits = recordInits();
  expect(await app.findByText("osv.dev answered 503")).toBeTruthy();
  expect(app.getByText(/failing since/)).toBeTruthy();
  expect(app.getByText("Terms need a review: osv.")).toBeTruthy();
  expect(app.getByText(/terms needs-review, read 2026-12-20/)).toBeTruthy();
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

test("the Admin confirms a threat profile mention and adds an assessed relation", async () => {
  const apt28 = { kind: "actor", sourceId: "mitre-attack", externalId: "G0007", name: "APT28" };
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/threat-links": {
      items: [
        {
          profile: apt28,
          target: { kind: "advisory", displayId: "CVE-2026-1" },
          title: "Router flaw",
          publishedAt: null,
        },
      ],
    },
    "/api/admin/threat-relations": { items: [] },
  });
  const inits = recordInits();
  fireEvent.click(
    await app.findByRole("button", { name: "Confirm G0007 in CVE-2026-1 Router flaw" }),
  );
  await app.findByText("No assessed relations yet.");
  const decided = inits.find((r) => r.path === "/api/admin/review/threat-links" && r.init?.body);
  expect(new Headers(decided?.init?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(decided?.init?.body))).toEqual({
    profile: { sourceId: "mitre-attack", externalId: "G0007" },
    target: { kind: "advisory", displayId: "CVE-2026-1" },
    decision: "confirmed",
  });

  typeInto(app.getByLabelText("From profile"), "misp-galaxy/5e0a");
  typeInto(app.getByLabelText("Relation"), "Same As");
  typeInto(app.getByLabelText("To profile"), "mitre-attack/G0007");
  typeInto(app.getByLabelText("Reason"), "Same group per CERT-X.");
  fireEvent.submit(app.getByRole("form", { name: "Add an assessed relation" }));
  expect(await app.findByText(/a relation in lower-case words with hyphens/)).toBeTruthy();
  expect(inits.some((r) => r.path === "/api/admin/threat-relations" && r.init?.body)).toBe(false);

  typeInto(app.getByLabelText("Relation"), "same-as");
  fireEvent.submit(app.getByRole("form", { name: "Add an assessed relation" }));
  await waitFor(() =>
    expect(inits.some((r) => r.path === "/api/admin/threat-relations" && r.init?.body)).toBe(true),
  );
  const saved = inits.find((r) => r.path === "/api/admin/threat-relations" && r.init?.body);
  expect(JSON.parse(String(saved?.init?.body))).toEqual({
    from: { sourceId: "misp-galaxy", externalId: "5e0a" },
    to: { sourceId: "mitre-attack", externalId: "G0007" },
    type: "same-as",
    reason: "Same group per CERT-X.",
  });
});

test("the Admin undoes a decision, with the CSRF token", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/decisions": {
      items: [
        {
          advisoryDisplayId: "CVE-2026-1",
          productSlug: "page-builders",
          decision: "rejected",
          decidedAt: "2026-12-19T12:00:00.000Z",
        },
      ],
    },
    "/api/admin/review/decisions/undo": new Response(null, { status: 204 }),
  });
  const inits = recordInits();
  fireEvent.click(await app.findByRole("button", { name: "Undo CVE-2026-1 and page-builders" }));
  const undo = await waitForRequest(inits, "/api/admin/review/decisions/undo");
  expect(undo?.method).toBe("POST");
  expect(new Headers(undo?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(undo?.body))).toEqual({
    advisoryDisplayId: "CVE-2026-1",
    productSlug: "page-builders",
  });
});

test("the Catalog editor opens an entry, previews its filter and shows the save's problems", async () => {
  const yaml =
    "categories:\n  - name: Critical\n    kind: advisory-filter\n    filter: { severity: [critical] }\n";
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/catalog/categories/critical": { yaml },
    "/api/admin/catalog/preview": {
      result: "valid",
      filters: [{ slug: "critical", advisoryCount: 12 }],
    },
    "/api/admin/catalog": { result: "invalid", problems: ["categories[0]: a problem"] },
  });
  const inits = recordInits();
  fireEvent.change(await app.findByLabelText("Kind"), { target: { value: "categories" } });
  typeInto(app.getByLabelText("Slug"), "critical");
  fireEvent.click(app.getByRole("button", { name: "Open" }));
  expect(
    await app.findByText("critical: 12 Advisories match this filter.", {}, { timeout: 2000 }),
  ).toBeTruthy();
  expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe(yaml);

  fireEvent.click(app.getByRole("button", { name: "Save" }));
  expect(await app.findByText("categories[0]: a problem")).toBeTruthy();
  const save = inits.find((r) => r.path === "/api/admin/catalog")?.init;
  expect(new Headers(save?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(save?.body))).toEqual({ yaml });
});

test("the Admin sets a zero-day label with an https proof, and sees conflicts and skips", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/zero-days": new Response(null, { status: 204 }),
    "/api/admin/review/merge-conflicts": {
      items: [
        {
          cveIds: ["CVE-2026-1", "CVE-2026-2"],
          sharedAliases: [],
          recordCount: 2,
          heldBackCount: 0,
          firstDetectedAt: "2026-12-19T12:00:00.000Z",
          updatedAt: "2026-12-19T12:00:00.000Z",
        },
      ],
    },
    "/api/admin/review/source-skips": {
      items: [
        {
          sourceId: "cve-list",
          kind: "gap",
          key: "2026-12-18",
          reason: "not-published",
          firstSeenAt: "2026-12-19T12:00:00.000Z",
          lastSeenAt: "2026-12-19T12:00:00.000Z",
        },
      ],
    },
  });
  const inits = recordInits();
  expect(await app.findByText("CVE-2026-1 · CVE-2026-2")).toBeTruthy();
  expect(await app.findByText("2026-12-18")).toBeTruthy();

  const label = {
    advisoryDisplayId: "CVE-2026-1",
    proofUrl: "http://vendor.example.com/psirt/1",
    statedBy: "Vendor",
    statedOn: "2026-12-20",
  };
  typeInto(app.getByLabelText("Advisory display ID"), label.advisoryDisplayId);
  typeInto(app.getByLabelText("Proof link (https)"), label.proofUrl);
  typeInto(app.getByLabelText("Stated by (vendor or CISA)"), label.statedBy);
  typeInto(app.getByLabelText("Stated on"), label.statedOn);
  fireEvent.click(app.getByRole("button", { name: "Set label" }));
  expect(await app.findByText(/an https proof link/)).toBeTruthy();

  typeInto(app.getByLabelText("Proof link (https)"), "https://vendor.example.com/psirt/1");
  fireEvent.click(app.getByRole("button", { name: "Set label" }));
  const set = await waitForRequest(inits, "/api/admin/review/zero-days", "POST");
  expect(new Headers(set?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(set?.body))).toEqual({
    ...label,
    proofUrl: "https://vendor.example.com/psirt/1",
  });
});

test("the Catalog editor deletes an entry, with the CSRF token, and shows a refusal", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/catalog/categories/web": {
      result: "invalid",
      problems: ['Category "web" still has Products; move them to another Category first'],
    },
  });
  const inits = recordInits();
  const confirm = window.confirm;
  window.confirm = () => true;
  try {
    fireEvent.change(await app.findByLabelText("Kind"), { target: { value: "categories" } });
    typeInto(app.getByLabelText("Slug"), "web");
    fireEvent.click(app.getByRole("button", { name: "Delete this Category" }));
    expect(await app.findByText(/still has Products/)).toBeTruthy();
  } finally {
    window.confirm = confirm;
  }
  const remove = inits.find((r) => r.path === "/api/admin/catalog/categories/web")?.init;
  expect(remove?.method).toBe("DELETE");
  expect(new Headers(remove?.headers).get("x-csrf-token")).toBe(TOKEN);
});

async function waitForRequest(
  inits: ReturnType<typeof recordInits>,
  path: string,
  method?: string,
) {
  const sent = (r: (typeof inits)[number]) =>
    r.path === path && (method === undefined || r.init?.method === method);
  for (let i = 0; i < 50 && !inits.some(sent); i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return inits.find(sent)?.init;
}

test("the Admin accepts Suggestions into the Catalog editor and rejects one", async () => {
  const suggestion = (
    id: number,
    kind: string,
    productName: string,
    productSlug: string | null,
  ) => ({
    id,
    kind,
    productName,
    productSlug,
    details: id === 1 ? "<b>not html</b>" : "",
    suggestedAt: "2026-12-24T12:00:00.000Z",
  });
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    // The fake answers GET and POST alike; the decision ignores its body.
    "/api/admin/review/suggestions": {
      items: [
        suggestion(1, "product", 'Acme "Router"', null),
        suggestion(2, "identifier", "nginx", "nginx"),
      ],
    },
    "/api/admin/catalog/products/nginx": { yaml: "products:\n  - name: nginx\n" },
  });
  const inits = recordInits();
  // Visitor text is plain text, never markup.
  expect(await app.findByText("<b>not html</b>")).toBeTruthy();

  const [acceptNew, acceptTracked] = app.getAllByRole("button", { name: "Accept and edit" });
  fireEvent.click(acceptNew as HTMLElement);
  const decide = await waitForRequest(inits, "/api/admin/review/suggestions", "POST");
  expect(new Headers(decide?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(decide?.body))).toEqual({ id: 1, decision: "accepted" });
  await waitFor(() =>
    expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe(
      'products:\n  - name: "Acme \\"Router\\""\n    categories: []\n    identifiers: []\n',
    ),
  );

  // The editor shows the accepted Suggestion's own words, as plain text.
  const note = 'New Product: Acme "Router"\n<b>not html</b>';
  expect(app.getByText((_, el) => el?.tagName === "P" && el.textContent === note)).toBeTruthy();

  // Unsaved editor text is replaced only once the Admin says so.
  typeInto(app.getByLabelText("Catalog YAML"), "products: []\n");
  const confirm = window.confirm;
  try {
    window.confirm = () => false;
    inits.length = 0;
    fireEvent.click(acceptTracked as HTMLElement);
    expect(inits.filter((r) => r.init?.method === "POST")).toEqual([]);
    expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe(
      "products: []\n",
    );
    window.confirm = () => true;
    fireEvent.click(acceptTracked as HTMLElement);
    await waitFor(() =>
      expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe(
        "products:\n  - name: nginx\n",
      ),
    );
  } finally {
    window.confirm = confirm;
  }
  expect((app.getByLabelText("Slug") as HTMLInputElement).value).toBe("nginx");

  inits.length = 0;
  fireEvent.click(app.getAllByRole("button", { name: "Reject" })[0] as HTMLElement);
  const reject = await waitForRequest(inits, "/api/admin/review/suggestions", "POST");
  expect(JSON.parse(String(reject?.body))).toEqual({ id: 1, decision: "rejected" });
});
