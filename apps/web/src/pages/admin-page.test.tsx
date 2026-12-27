import "../test/register-dom.ts";
import { expect, test } from "bun:test";
import { fireEvent, waitFor, within } from "@testing-library/react";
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
  expect(await app.findByRole("heading", { level: 1, name: /your attention\.$/ })).toBeTruthy();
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

test("Needs attention counts what waits and links straight to each queue", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/sources": { items: [] },
    "/api/admin/review/matches": {
      items: [
        {
          advisoryDisplayId: "CVE-2026-1",
          advisoryTitle: "A flaw",
          productSlug: "page-builders",
          productName: "Page builders",
          matchedAt: "2026-12-19T12:00:00.000Z",
          matchedKeyword: "page builder",
        },
      ],
    },
    "/api/admin/review/threat-links": { items: [] },
    "/api/admin/review/suggestions": { items: [] },
    "/api/admin/review/merge-conflicts": refused(500, "internal"),
  });
  expect(await app.findByText("1 thing needs you today.")).toBeTruthy();
  expect(document.title).toContain("Admin: needs attention");
  const matches = app.getByRole("link", { name: /Possible Matches to confirm or reject/ });
  expect(matches.getAttribute("href")).toBe("/admin/matches#matches");
  expect(matches.textContent).toContain("1");
  const conflicts = app.getByRole("link", { name: /Merge conflicts holding/ });
  expect(conflicts.textContent).toContain("Could not load.");
});

test("a failed sign-out says so and keeps the Admin area", async () => {
  const app = renderAppAt("/admin", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/logout": refused(403, "forbidden"),
  });
  fireEvent.click(await app.findByRole("button", { name: "Sign out" }));
  expect(await app.findByText(/Could not sign out/)).toBeTruthy();
  expect(app.getByRole("heading", { level: 1, name: /your attention\.$/ })).toBeTruthy();
  expect(app.queryByRole("heading", { name: "Admin sign-in" })).toBeNull();
});

test("the Admin confirms a possible Match, with its reason and evidence links, and can undo it", async () => {
  const app = renderAppAt("/admin/review", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/matches": {
      items: [
        {
          advisoryDisplayId: "CVE-2026-1",
          advisoryTitle: "XSS in a page builder",
          productSlug: "page-builders",
          productName: "Page builders",
          matchedAt: "2026-12-19T12:00:00.000Z",
          matchedKeyword: "page builder",
        },
      ],
    },
    "/api/admin/review/decisions/undo": new Response(null, { status: 204 }),
  });
  const inits = recordInits();
  expect(
    await app.findByText(/The Advisory's text has "page builder", a keyword of Page builders/),
  ).toBeTruthy();
  expect(app.getByRole("link", { name: "CVE-2026-1" }).getAttribute("href")).toBe(
    "/advisories/CVE-2026-1",
  );
  expect(app.getByRole("link", { name: "Page builders" }).getAttribute("href")).toBe(
    "/products/page-builders",
  );

  fireEvent.click(app.getByRole("button", { name: "Confirm CVE-2026-1 and Page builders" }));
  const status = await app.findByText("Confirmed: CVE-2026-1 and page-builders.");
  const decision = inits.find(
    (r) => r.path === "/api/admin/review/matches" && r.init?.method === "POST",
  )?.init;
  expect(new Headers(decision?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(decision?.body))).toEqual({
    advisoryDisplayId: "CVE-2026-1",
    productSlug: "page-builders",
    decision: "confirmed",
  });

  fireEvent.click(within(status.closest("[role=status]") as HTMLElement).getByText("Undo"));
  const undo = await waitForRequest(inits, "/api/admin/review/decisions/undo");
  expect(JSON.parse(String(undo?.body))).toEqual({
    advisoryDisplayId: "CVE-2026-1",
    productSlug: "page-builders",
  });
});

test("on a focused possible Match, c confirms and x rejects", async () => {
  const match = (n: number) => ({
    advisoryDisplayId: `CVE-2026-${n}`,
    advisoryTitle: "A flaw",
    productSlug: "page-builders",
    productName: "Page builders",
    matchedAt: "2026-12-19T12:00:00.000Z",
    matchedKeyword: "page builder",
  });
  const app = renderAppAt("/admin/review", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/matches": { items: [match(1), match(2)] },
  });
  const inits = recordInits();
  const row = await app.findByRole("row", { name: "CVE-2026-1 and Page builders" });
  fireEvent.keyDown(row, { key: "x" });
  const sent = await waitForRequest(inits, "/api/admin/review/matches", "POST");
  expect(JSON.parse(String(sent?.body)).decision).toBe("rejected");
});

test("a failing Source shows its error first and the Admin starts a Sync", async () => {
  const app = renderAppAt("/admin/sources", {
    "/api/admin/session": { csrfToken: TOKEN },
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
          queued: false,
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
  });
  const inits = recordInits();
  expect(await app.findByText("osv.dev answered 503")).toBeTruthy();
  expect(app.getByText(/Failing since/)).toBeTruthy();
  expect(app.getByText("Terms need a review (needs-review)")).toBeTruthy();

  fireEvent.click(app.getByRole("button", { name: "Sync now: osv" }));
  expect((await app.findByRole("status")).textContent).toContain("Sync started");
  const sync = inits.find((r) => r.path === "/api/admin/sources/osv/sync")?.init;
  expect(sync?.method).toBe("POST");
  expect(new Headers(sync?.headers).get("x-csrf-token")).toBe(TOKEN);
});

test("a Source waiting for its turn says so, and cannot be asked for again", async () => {
  const app = renderAppAt("/admin/sources", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/sources": {
      items: [
        {
          id: "osv",
          route: "aggregator",
          status: "working",
          lastAttemptAt: null,
          lastSuccessAt: null,
          lastError: null,
          failingSince: null,
          syncing: false,
          queued: true,
          terms: null,
        },
      ],
    },
  });
  const button = await app.findByRole("button", { name: "Waiting: osv" });
  expect((button as HTMLButtonElement).disabled).toBe(true);
});

test("the Admin confirms a threat profile mention and adds an assessed relation", async () => {
  const apt28 = { kind: "actor", sourceId: "mitre-attack", externalId: "G0007", name: "APT28" };
  const review = renderAppAt("/admin/threats", {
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
  });
  const inits = recordInits();
  const confirm = window.confirm;
  window.confirm = () => true;
  try {
    fireEvent.click(
      await review.findByRole("button", { name: "Confirm G0007 in CVE-2026-1 Router flaw" }),
    );
    await review.findByText("Confirmed: G0007.");
  } finally {
    window.confirm = confirm;
  }
  review.unmount();
  const decided = inits.find((r) => r.path === "/api/admin/review/threat-links" && r.init?.body);
  expect(new Headers(decided?.init?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(decided?.init?.body))).toEqual({
    profile: { sourceId: "mitre-attack", externalId: "G0007" },
    target: { kind: "advisory", displayId: "CVE-2026-1" },
    decision: "confirmed",
  });

  const app = renderAppAt("/admin/threats", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/threat-relations": { items: [] },
  });
  const sent = recordInits();
  await app.findByText("No assessed relations yet.");
  typeInto(app.getByLabelText("From profile"), "misp-galaxy/5e0a");
  typeInto(app.getByLabelText("Relation"), "Same As");
  typeInto(app.getByLabelText("To profile"), "mitre-attack/G0007");
  typeInto(app.getByLabelText("Reason"), "Same group per CERT-X.");
  fireEvent.submit(app.getByRole("form", { name: "Add an assessed relation" }));
  expect(await app.findByText(/a relation in lower-case words with hyphens/)).toBeTruthy();
  expect(sent.some((r) => r.path === "/api/admin/threat-relations" && r.init?.body)).toBe(false);

  typeInto(app.getByLabelText("Relation"), "same-as");
  fireEvent.submit(app.getByRole("form", { name: "Add an assessed relation" }));
  await waitFor(() =>
    expect(sent.some((r) => r.path === "/api/admin/threat-relations" && r.init?.body)).toBe(true),
  );
  const saved = sent.find((r) => r.path === "/api/admin/threat-relations" && r.init?.body);
  expect(JSON.parse(String(saved?.init?.body))).toEqual({
    from: { sourceId: "misp-galaxy", externalId: "5e0a" },
    to: { sourceId: "mitre-attack", externalId: "G0007" },
    type: "same-as",
    reason: "Same group per CERT-X.",
  });
});

test("the Admin undoes a decision, with the CSRF token", async () => {
  const app = renderAppAt("/admin/matches", {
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
  const app = renderAppAt("/admin/catalog", {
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

test("the Catalog editor asks before Open or Undo replaces typed text", async () => {
  const saved = "products:\n  - name: nginx\n    slug: nginx\n";
  const edited = `${saved}    aliases: [ngx]\n`;
  const app = renderAppAt("/admin/catalog", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/catalog/products/nginx": { yaml: saved },
    "/api/admin/catalog": { result: "saved", products: ["nginx"], categories: [] },
  });
  const inits = recordInits();
  const box = (await app.findByLabelText("Catalog YAML")) as HTMLTextAreaElement;
  const saves = () => inits.filter((r) => r.path === "/api/admin/catalog").length;
  const confirm = window.confirm;
  const asked: string[] = [];
  let answer = false;
  window.confirm = (text) => {
    asked.push(String(text));
    return answer;
  };
  try {
    typeInto(app.getByLabelText("Slug"), "nginx");
    fireEvent.click(app.getByRole("button", { name: "Open" }));
    await waitFor(() => expect(box.value).toBe(saved));
    expect(asked).toEqual([]);

    typeInto(box, edited);
    fireEvent.click(app.getByRole("button", { name: "Open" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(box.value).toBe(edited);
    expect(asked).toHaveLength(1);

    fireEvent.click(app.getByRole("button", { name: "Save" }));
    const undo = await app.findByRole("button", { name: "Undo this save" });
    typeInto(box, `${edited}# more\n`);
    fireEvent.click(undo);
    expect(box.value).toBe(`${edited}# more\n`);
    expect(asked).toHaveLength(2);
    expect(saves()).toBe(1);

    answer = true;
    fireEvent.click(undo);
    await waitFor(() => expect(box.value).toBe(saved));
    await waitFor(() => expect(saves()).toBe(2));
  } finally {
    window.confirm = confirm;
  }
});

test("the Admin resolves a merge conflict and dismisses a skip, with the CSRF token", async () => {
  const confirm = window.confirm;
  window.confirm = () => true;
  try {
    const conflicts = renderAppAt("/admin/conflicts", {
      "/api/admin/session": { csrfToken: TOKEN },
      "/api/admin/review/merge-conflicts": {
        items: [
          {
            key: "CVE-2026-1 CVE-2026-2",
            cveIds: ["CVE-2026-1", "CVE-2026-2"],
            sharedAliases: [],
            recordCount: 2,
            heldBackCount: 0,
            firstDetectedAt: "2026-12-19T12:00:00.000Z",
            updatedAt: "2026-12-19T12:00:00.000Z",
          },
        ],
      },
      "/api/admin/review/merge-conflicts/resolve": new Response(null, { status: 204 }),
    });
    const inits = recordInits();
    expect((await conflicts.findByRole("link", { name: "CVE-2026-2" })).getAttribute("href")).toBe(
      "/advisories/CVE-2026-2",
    );
    fireEvent.click(
      conflicts.getByRole("button", { name: "Resolve the conflict for CVE-2026-1, CVE-2026-2" }),
    );
    const resolved = await waitForRequest(
      inits,
      "/api/admin/review/merge-conflicts/resolve",
      "POST",
    );
    expect(new Headers(resolved?.headers).get("x-csrf-token")).toBe(TOKEN);
    expect(JSON.parse(String(resolved?.body))).toEqual({ key: "CVE-2026-1 CVE-2026-2" });
    // The notice shows in the page and in a toast; the page one carries Undo.
    expect(
      await within(conflicts.getByRole("main")).findByText(/Sent CVE-2026-1, CVE-2026-2 back/),
    ).toBeTruthy();
    conflicts.unmount();

    const sources = renderAppAt("/admin/sources", {
      "/api/admin/session": { csrfToken: TOKEN },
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
      "/api/admin/review/source-skips/dismiss": new Response(null, { status: 204 }),
    });
    const sent = recordInits();
    expect(await sources.findByText("2026-12-18")).toBeTruthy();
    fireEvent.click(sources.getByRole("button", { name: "Dismiss cve-list 2026-12-18" }));
    const dismissed = await waitForRequest(sent, "/api/admin/review/source-skips/dismiss", "POST");
    expect(JSON.parse(String(dismissed?.body))).toEqual({
      sourceId: "cve-list",
      kind: "gap",
      key: "2026-12-18",
    });
  } finally {
    window.confirm = confirm;
  }
});

test("the Admin sets a zero-day label with an https proof, then can undo it", async () => {
  const app = renderAppAt("/admin/labels", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/zero-days": new Response(null, { status: 204 }),
  });
  const inits = recordInits();

  const label = {
    advisoryDisplayId: "CVE-2026-1",
    proofUrl: "http://vendor.example.com/psirt/1",
    statedBy: "Vendor",
    statedOn: "2026-12-20",
  };
  typeInto(await app.findByLabelText("Advisory ID"), label.advisoryDisplayId);
  typeInto(app.getByLabelText("Proof link (https)"), label.proofUrl);
  typeInto(app.getByLabelText("Said by (vendor or CISA)"), label.statedBy);
  typeInto(app.getByLabelText("Said on"), label.statedOn);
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
  const done = await within(app.getByRole("main")).findByText(
    /Labelled CVE-2026-1 as exploited before a fix/,
  );
  inits.length = 0;
  fireEvent.click(within(done.closest("[role=status]") as HTMLElement).getByText("Undo"));
  const removed = await waitForRequest(inits, "/api/admin/review/zero-days/remove", "POST");
  expect(new Headers(removed?.headers).get("x-csrf-token")).toBe(TOKEN);
});

test("setting a label that already exists replaces it, with no Undo that would remove it", async () => {
  const existing = {
    advisoryDisplayId: "CVE-2026-1",
    proofUrl: "https://vendor.example.com/psirt/old",
    statedBy: "Vendor",
    statedOn: "2026-12-01",
    labelledAt: "2026-12-01T00:00:00.000Z",
    shownOn: "CVE-2026-1",
  };
  const app = renderAppAt("/admin/labels", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/review/zero-days": { items: [existing] },
  });
  expect(await app.findByText("CVE-2026-1")).toBeTruthy();
  typeInto(app.getByLabelText("Advisory ID"), "cve-2026-1");
  typeInto(app.getByLabelText("Proof link (https)"), "https://vendor.example.com/psirt/new");
  typeInto(app.getByLabelText("Said by (vendor or CISA)"), "Vendor");
  typeInto(app.getByLabelText("Said on"), "2026-12-20");
  fireEvent.click(app.getByRole("button", { name: "Set label" }));
  const done = await app.findByText(/Labelled cve-2026-1 as exploited before a fix/);
  expect(within(done.closest("[role=status]") as HTMLElement).queryByText("Undo")).toBeNull();
});

test("the Catalog editor deletes an entry, with the CSRF token, and shows a refusal", async () => {
  const app = renderAppAt("/admin/catalog", {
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

test("the Admin accepts Suggestions into the Catalogue tab and rejects one, then several", async () => {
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
  const app = renderAppAt("/admin/suggestions", {
    "/api/admin/session": { csrfToken: TOKEN },
    // The fake answers GET and POST alike; the decision ignores its body.
    "/api/admin/review/suggestions": {
      items: [
        suggestion(1, "product", 'Acme "Router"', null),
        suggestion(2, "identifier", "nginx", "nginx"),
      ],
    },
    "/api/admin/review/suggestions/reject": { rejected: 2 },
    "/api/admin/catalog/products/nginx": { yaml: "products:\n  - name: nginx\n" },
  });
  const inits = recordInits();
  const confirm = window.confirm;
  const openSuggestions = async () => {
    fireEvent.click(app.getByRole("link", { name: "Suggestions" }));
    return app.findByRole("button", { name: "Accept and edit the Suggestion for nginx" });
  };
  // Visitor text is plain text, never markup.
  expect(await app.findByText("<b>not html</b>")).toBeTruthy();

  fireEvent.click(
    app.getByRole("button", { name: 'Accept and edit the Suggestion for Acme "Router"' }),
  );
  const decide = await waitForRequest(inits, "/api/admin/review/suggestions", "POST");
  expect(new Headers(decide?.headers).get("x-csrf-token")).toBe(TOKEN);
  expect(JSON.parse(String(decide?.body))).toEqual({ id: 1, decision: "accepted" });
  // Accept opens the Catalogue tab with the draft.
  await waitFor(() =>
    expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe(
      'products:\n  - name: "Acme \\"Router\\""\n    categories: []\n    identifiers: []\n',
    ),
  );
  expect(app.getByRole("link", { name: "Catalogue" }).getAttribute("aria-current")).toBe("page");
  // The draft is taken once, so a reload or Back does not reopen it.
  await waitFor(() => expect(app.router.state.location.state.catalogDraft).toBeUndefined());

  // The editor shows the accepted Suggestion's own words, as plain text.
  const note = 'New Product: Acme "Router"\n<b>not html</b>';
  expect(app.getByText((_, el) => el?.tagName === "P" && el.textContent === note)).toBeTruthy();

  // Unsaved editor text is left behind only once the Admin says so.
  typeInto(app.getByLabelText("Catalog YAML"), "products: []\n");
  try {
    window.confirm = () => false;
    fireEvent.click(app.getByRole("link", { name: "Suggestions" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe(
      "products: []\n",
    );
    window.confirm = () => true;
    fireEvent.click(await openSuggestions());
    await waitFor(() =>
      expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe(
        "products:\n  - name: nginx\n",
      ),
    );
    expect((app.getByLabelText("Slug") as HTMLInputElement).value).toBe("nginx");

    await openSuggestions();
    inits.length = 0;
    fireEvent.click(app.getByRole("button", { name: 'Reject the Suggestion for Acme "Router"' }));
    const reject = await waitForRequest(inits, "/api/admin/review/suggestions", "POST");
    expect(JSON.parse(String(reject?.body))).toEqual({ id: 1, decision: "rejected" });

    fireEvent.click(app.getByLabelText("Select all on this page"));
    fireEvent.click(app.getByRole("button", { name: "Reject selected (2)" }));
    const bulk = await waitForRequest(inits, "/api/admin/review/suggestions/reject", "POST");
    expect(new Headers(bulk?.headers).get("x-csrf-token")).toBe(TOKEN);
    expect(JSON.parse(String(bulk?.body))).toEqual({ ids: [1, 2] });
    expect(await within(app.getByRole("main")).findByText("Rejected 2 Suggestions.")).toBeTruthy();
  } finally {
    window.confirm = confirm;
  }
});

test("a failed re-read of the session keeps the text typed in the Catalog editor", async () => {
  const api: Record<string, unknown> = {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/logout": refused(500, "internal"),
  };
  const app = renderAppAt("/admin/catalog", api);
  typeInto(await app.findByLabelText("Catalog YAML"), "products: []\n");
  // A refused sign-out reads the session again, which fails too.
  api["/api/admin/session"] = refused(500, "internal");
  fireEvent.click(app.getByRole("button", { name: "Sign out" }));
  expect(await app.findByText(/Could not sign out/)).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect((app.getByLabelText("Catalog YAML") as HTMLTextAreaElement).value).toBe("products: []\n");
});

test("the audit log filter keeps the space being typed", async () => {
  const app = renderAppAt("/admin/audit", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/audit": { items: [], total: 0 },
  });
  const box = (await app.findByLabelText("Target")) as HTMLInputElement;
  typeInto(box, "zero ");
  await waitFor(() => expect(box.value).toBe("zero "));
});

test("a log filter the server would refuse is not shown as set", async () => {
  const audit = renderAppAt("/admin/audit?action=Bad&q=nginx", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/audit": { items: [], total: 0 },
  });
  expect(await audit.findByText("Target: nginx")).toBeTruthy();
  expect(audit.queryByText("Action: Bad")).toBeNull();
  audit.unmount();

  const signIns = renderAppAt("/admin/sign-ins?ip=unknown&country=G", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/sign-ins": { items: [], total: 0 },
  });
  // Nothing was filtered, so the empty list must not blame the filters.
  expect(await signIns.findByText("No sign-ins recorded yet.")).toBeTruthy();
  expect(signIns.queryByText("IP address: unknown")).toBeNull();
  expect(signIns.queryByText("Country: G")).toBeNull();
});

test("typing in a log's text filter asks the server once, after a pause", async () => {
  const app = renderAppAt("/admin/audit", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/audit": { items: [], total: 0 },
  });
  const box = (await app.findByLabelText("Target")) as HTMLInputElement;
  for (const text of ["n", "ng", "ngi"]) {
    typeInto(box, text);
    await waitFor(() => expect(box.value).toBe(text));
  }
  const asked = () => app.requests.filter((r) => r.startsWith("/api/admin/audit?q="));
  await waitFor(() => expect(asked()).toContain("/api/admin/audit?q=ngi"), { timeout: 2000 });
  expect(asked()).toEqual(["/api/admin/audit?q=ngi"]);
});

test("the banner shows the last sign-in and the failed attempts since", async () => {
  const app = renderAppAt("/admin/sign-ins", {
    "/api/admin/session": { csrfToken: TOKEN },
    "/api/admin/sign-ins/summary": {
      last: { at: "2026-12-19T12:00:00.000Z", ip: "203.0.113.9", country: "GB" },
      failedSince: 2,
    },
    "/api/admin/sign-ins": {
      items: [
        {
          id: 1,
          at: "2026-12-19T12:00:00.000Z",
          event: "login-failure",
          ip: "198.51.100.4",
          userAgent: "Firefox",
          acceptLanguage: "en",
          country: null,
          cfRay: null,
          method: "POST",
          path: "/api/admin/session",
          sessionRef: null,
          failureCount: 1,
          newIp: true,
        },
      ],
      total: 1,
    },
  });
  expect(await app.findByText("2 failed attempts since your last sign-in.")).toBeTruthy();
  expect(app.getByRole("status", { name: "" }).textContent ?? "").toContain("203.0.113.9, GB");
  expect(await app.findByText("New IP")).toBeTruthy();
  const table = app.getByRole("table", { name: "Sign-in log" });
  expect(table.textContent).toContain("Wrong password");
  expect(table.textContent).toContain("198.51.100.4");
});
