import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { createAppRouter } from "../app-router.tsx";

/** What the fake API answers per path: wire JSON, or a whole Response (e.g. an error). */
export type FakeApi = Record<string, unknown>;

/**
 * Renders the whole website at `url` with a fake `/api` in place of fetch. A
 * path not in `api` answers 404 with the contract's error shape. `requests`
 * records every path and query the page asked for, a query sent as a POST body included.
 */
export function renderAppAt(url: string, api: FakeApi) {
  const requests: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const target = new URL(String(input), "http://localhost");
    if (init?.body instanceof URLSearchParams) target.search = init.body.toString();
    requests.push(decodeURIComponent(target.pathname + target.search));
    // A key with its query string, such as `/api/bulletins?breaking=true&limit=5`, wins over the bare path.
    const body = api[target.pathname + target.search] ?? api[target.pathname];
    if (body instanceof Response) return body.clone();
    if (body === undefined) {
      return Response.json({ error: { code: "not-found", message: "Not found" } }, { status: 404 });
    }
    return Response.json(body);
  }) as typeof fetch;
  const router = createAppRouter(createMemoryHistory({ initialEntries: [url] }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router, requests };
}
