/**
 * A fake `/api/admin` for the Admin's e2e tasks (admin-tasks.e2e.ts): one
 * state per signed-in browser, keyed by its cookie, so tests running side by
 * side never see each other's decisions. Password "e2e-admin" only; nothing
 * here is the real server's security (that is tested in apps/server).
 */

const PASSWORD = "e2e-admin";
const CSRF = "c".repeat(43);
const COOKIE = "e2e-admin-session";
const AT = "2026-12-23T09:00:00.000Z";

type Json = Record<string, unknown>;

function freshState() {
  return {
    matches: [
      {
        advisoryDisplayId: "CVE-2026-00002",
        advisoryTitle: "Stored XSS in a page builder plugin",
        productSlug: "elementor",
        productName: "Elementor",
        matchedKeyword: "page builder",
        matchedAt: AT,
      },
      {
        advisoryDisplayId: "CVE-2026-00003",
        advisoryTitle: "Path traversal in a file manager",
        productSlug: "wp-file-manager",
        productName: "WP File Manager",
        matchedKeyword: "file manager",
        matchedAt: AT,
      },
    ] as Json[],
    decisions: [] as Json[],
    sources: [
      source("cve-list", "working", false),
      source("osv", "failing", false, "osv.dev answered 503 Service Unavailable"),
    ],
    syncsLeft: new Map<string, number>(),
    suggestions: [
      {
        id: 1,
        kind: "product",
        productName: "Acme Router",
        productSlug: null,
        details: "We run it at the edge.",
        suggestedAt: AT,
      },
    ] as Json[],
    catalog: new Map<string, string>([["products/nginx", "products:\n  - name: nginx\n"]]),
    zeroDays: [] as Json[],
    conflicts: [
      {
        key: "CVE-2026-00004 CVE-2026-00005",
        cveIds: ["CVE-2026-00004", "CVE-2026-00005"],
        sharedAliases: ["GHSA-aaaa-bbbb-cccc"],
        recordCount: 2,
        heldBackCount: 2,
        firstDetectedAt: AT,
        updatedAt: AT,
      },
    ] as Json[],
    skips: [
      {
        sourceId: "cve-list",
        kind: "gap",
        key: "2026-12-18",
        reason: "not-published",
        firstSeenAt: AT,
        lastSeenAt: AT,
      },
    ] as Json[],
    // Thirty older changes, so the audit log has a second page.
    audit: Array.from({ length: 30 }, (_, i) => ({
      id: 30 - i,
      at: new Date(Date.parse(AT) - (i + 1) * 3_600_000).toISOString(),
      action: i % 2 === 0 ? "zero-day.set" : "catalog.save",
      target: i % 2 === 0 ? `CVE-2026-${String(100 + i).padStart(5, "0")}` : `products/p${i}`,
      before: null,
      after: null,
    })) as Json[],
    siteName: null as string | null,
  };
}
type State = ReturnType<typeof freshState>;

function source(id: string, status: string, syncing: boolean, lastError: string | null = null) {
  return {
    id,
    route: "aggregator",
    status,
    lastAttemptAt: AT,
    lastSuccessAt: status === "working" ? AT : null,
    lastError,
    failingSince: status === "failing" ? AT : null,
    syncing,
    queued: false,
    terms: {
      credit: id,
      store: "full",
      display: "full",
      redistribute: "allowed",
      commercial: "allowed",
      reviewedAt: "2026-12-01",
      review: "reviewed",
      caveats: "",
    },
  };
}

const states = new Map<string, State>();
// Sign-ins per browser, by its `e2e-client` cookie: a failed sign-in has no session yet.
type SignIn = { id: number; at: string; event: string; ip: string; sessionRef: string | null };
const signIns = new Map<string, SignIn[]>();
const CLIENT = /e2e-client=([\w-]+)/;

function signInsOf(request: Request): SignIn[] {
  const client = (request.headers.get("cookie") ?? "").match(CLIENT)?.[1] ?? crypto.randomUUID();
  const rows = signIns.get(client) ?? [];
  signIns.set(client, rows);
  return rows;
}

function recordSignIn(rows: SignIn[], event: string, sessionRef: string | null = null) {
  rows.unshift({
    id: rows.length + 1,
    at: new Date().toISOString(),
    event,
    ip: "127.0.0.1",
    sessionRef,
  });
}
const refused = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status });

function sessionOf(request: Request): State | undefined {
  const cookie = request.headers.get("cookie") ?? "";
  const id = cookie.match(new RegExp(`${COOKIE}=([\\w-]+)`))?.[1];
  return id === undefined ? undefined : states.get(id);
}

function audit(state: State, action: string, target: string, after: unknown) {
  state.audit.unshift({
    id: state.audit.length + 1,
    at: new Date().toISOString(),
    action,
    target,
    before: null,
    after,
  });
}

function pageOf<T>(items: T[], q: URLSearchParams) {
  const offset = Number(q.get("offset") ?? 0);
  const limit = Number(q.get("limit") ?? 25);
  return { items: items.slice(offset, offset + limit), total: items.length };
}

/** The answer to an `/api/admin` request, or undefined for any other path. */
export async function answerAdmin(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);
  // The public name follows this browser's Admin setting, so parallel tests never share it.
  if (url.pathname === "/api/site") {
    return Response.json({ name: sessionOf(request)?.siteName ?? "Threat Intel", logoUrl: null });
  }
  if (!url.pathname.startsWith("/api/admin/")) return undefined;
  const path = url.pathname.slice("/api/admin".length);
  const method = request.method;

  if (path === "/login" && method === "POST") {
    const { password } = (await request.json()) as { password?: string };
    const rows = signInsOf(request);
    if (password !== PASSWORD) {
      recordSignIn(rows, "login-failure");
      return refused(401, "unauthorized");
    }
    const id = crypto.randomUUID();
    states.set(id, freshState());
    recordSignIn(rows, "login-success", id.slice(0, 12));
    return Response.json(
      { csrfToken: CSRF },
      { headers: { "set-cookie": `${COOKIE}=${id}; Path=/; HttpOnly; SameSite=Strict` } },
    );
  }
  const state = sessionOf(request);
  if (state === undefined) return refused(401, "unauthorized");
  if (path === "/session") return Response.json({ csrfToken: CSRF });
  if (method !== "GET" && request.headers.get("x-csrf-token") !== CSRF) {
    return refused(403, "forbidden");
  }
  const body = method === "GET" ? {} : ((await request.json().catch(() => ({}))) as Json);
  const done = () => new Response(null, { status: 204 });

  if (path === "/logout") {
    recordSignIn(signInsOf(request), "logout");
    return done();
  }
  if (path === "/review/matches") {
    if (method === "GET") return Response.json({ items: state.matches });
    state.matches = state.matches.filter(
      (m) =>
        !(
          m["advisoryDisplayId"] === body["advisoryDisplayId"] &&
          m["productSlug"] === body["productSlug"]
        ),
    );
    state.decisions.unshift({ ...body, decidedAt: new Date().toISOString() });
    audit(state, "match.decide", `${body["advisoryDisplayId"]} ${body["productSlug"]}`, body);
    return done();
  }
  if (path === "/review/decisions") return Response.json({ items: state.decisions });
  if (path === "/review/decisions/undo") {
    state.decisions = state.decisions.filter(
      (d) =>
        !(
          d["advisoryDisplayId"] === body["advisoryDisplayId"] &&
          d["productSlug"] === body["productSlug"]
        ),
    );
    audit(state, "match.undo", `${body["advisoryDisplayId"]} ${body["productSlug"]}`, null);
    return done();
  }
  if (path === "/sources") {
    // A started Sync ends after two reads, failing ones then work.
    for (const s of state.sources) {
      const left = state.syncsLeft.get(s.id);
      if (left === undefined) continue;
      if (left > 0) state.syncsLeft.set(s.id, left - 1);
      else {
        state.syncsLeft.delete(s.id);
        Object.assign(s, source(s.id, "working", false));
      }
    }
    return Response.json({ items: state.sources });
  }
  const sync = path.match(/^\/sources\/([\w-]+)\/sync$/);
  if (sync) {
    const s = state.sources.find((x) => x.id === sync[1]);
    if (s === undefined) return refused(404, "not-found");
    if (s.syncing) return Response.json({ result: "already-running" });
    s.syncing = true;
    state.syncsLeft.set(s.id, 2);
    audit(state, "source.sync", s.id, null);
    return Response.json({ result: "started" });
  }
  if (path === "/review/suggestions") {
    if (method === "GET") return Response.json({ items: state.suggestions });
    state.suggestions = state.suggestions.filter((s) => s["id"] !== body["id"]);
    audit(state, "suggestion.decide", String(body["id"]), body);
    return done();
  }
  if (path === "/catalog/preview") return Response.json({ result: "valid", filters: [] });
  if (path === "/catalog" && method === "POST") {
    const yaml = String(body["yaml"] ?? "");
    const name = yaml.match(/name: "?([^"\n]+)"?/)?.[1] ?? "entry";
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    state.catalog.set(`products/${slug}`, yaml);
    audit(state, "catalog.save", `products/${slug}`, { yaml });
    return Response.json({ result: "saved", products: [slug], categories: [] });
  }
  const entry = path.match(/^\/catalog\/(products|categories)\/([\w-]+)$/);
  if (entry) {
    const yaml = state.catalog.get(`${entry[1]}/${entry[2]}`);
    if (method === "DELETE") return Response.json({ result: "deleted" });
    return yaml === undefined ? refused(404, "not-found") : Response.json({ yaml });
  }
  if (path === "/review/zero-days") {
    if (method === "GET") return Response.json({ items: state.zeroDays });
    state.zeroDays.unshift({
      ...body,
      labelledAt: new Date().toISOString(),
      shownOn: body["advisoryDisplayId"],
    });
    audit(state, "zero-day.set", String(body["advisoryDisplayId"]), body);
    return done();
  }
  if (path === "/review/zero-days/remove") {
    state.zeroDays = state.zeroDays.filter(
      (z) => z["advisoryDisplayId"] !== body["advisoryDisplayId"],
    );
    audit(state, "zero-day.remove", String(body["advisoryDisplayId"]), null);
    return done();
  }
  if (path === "/review/threat-links" && method === "GET") return Response.json({ items: [] });
  if (path === "/threat-relations" && method === "GET") return Response.json({ items: [] });
  if (path === "/review/merge-conflicts") return Response.json({ items: state.conflicts });
  const conflictAction = path.match(/^\/review\/merge-conflicts\/(resolve|dismiss)$/);
  if (conflictAction && method === "POST") {
    const before = state.conflicts.length;
    state.conflicts = state.conflicts.filter((c) => c["key"] !== body["key"]);
    if (state.conflicts.length === before) return refused(404, "not-found");
    audit(state, `merge-conflict.${conflictAction[1]}`, String(body["key"]), null);
    return done();
  }
  if (path === "/review/source-skips") return Response.json({ items: state.skips });
  const skipAction = path.match(/^\/review\/source-skips\/(resolve|dismiss)$/);
  if (skipAction && method === "POST") {
    const same = (s: Json) =>
      s["sourceId"] === body["sourceId"] && s["kind"] === body["kind"] && s["key"] === body["key"];
    if (!state.skips.some(same)) return refused(404, "not-found");
    state.skips = state.skips.filter((s) => !same(s));
    audit(state, `source-skip.${skipAction[1]}`, String(body["key"]), null);
    return done();
  }
  if (path === "/audit") {
    const q = url.searchParams;
    const items = state.audit.filter(
      (a) =>
        (!q.get("action") || a["action"] === q.get("action")) &&
        (!q.get("q") || String(a["target"]).includes(String(q.get("q")))),
    );
    return Response.json(pageOf(items, q));
  }
  if (path === "/sign-ins") {
    const rows = signInsOf(request).map((r) => ({
      ...r,
      userAgent: "e2e browser",
      acceptLanguage: "en",
      country: null,
      cfRay: null,
      method: "POST",
      path: "/api/admin/login",
      failureCount: r.event === "login-failure" ? 1 : null,
      newIp: false,
    }));
    const event = url.searchParams.get("event");
    return Response.json(
      pageOf(event ? rows.filter((r) => r.event === event) : rows, url.searchParams),
    );
  }
  if (path === "/sign-ins/summary") {
    const rows = signInsOf(request);
    const ref = (request.headers.get("cookie") ?? "")
      .match(`${COOKIE}=([\\w-]+)`)?.[1]
      ?.slice(0, 12);
    const last = rows.find((r) => r.event === "login-success" && r.sessionRef !== ref);
    const failedSince = rows.filter(
      (r) => r.event === "login-failure" && (last === undefined || r.at > last.at),
    ).length;
    return Response.json({
      last: last ? { at: last.at, ip: last.ip, country: "GB" } : null,
      failedSince,
    });
  }
  const siteSettings = () =>
    Response.json({
      name: state.siteName,
      hasLogo: false,
      nameFromEnv: false,
      logoFromEnv: false,
      shown: { name: state.siteName ?? "Threat Intel", logoUrl: null },
    });
  if (path === "/site-settings") return siteSettings();
  if (path === "/site-settings/name" && method === "PUT") {
    const name = typeof body["name"] === "string" ? body["name"].trim() : null;
    audit(state, "site.name", "site", { before: state.siteName, after: name });
    state.siteName = name;
    return siteSettings();
  }
  return refused(404, "not-found");
}
