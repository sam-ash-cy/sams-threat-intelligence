import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { shouldRetry } from "./api/read-api.ts";
import { reportClientError, reportUncaughtClientErrors } from "./api/report-client-errors.ts";
import { createAppRouter } from "./app-router.tsx";
import { applyRememberedTheme } from "./ui/theme-toggle.tsx";
import "./styles.css";

applyRememberedTheme();
reportUncaughtClientErrors();

// Data changes only at each Sync (ADR-0008), so a minute's cache is plenty.
const queryClient = new QueryClient({
  // "always": offline, a request fails into the error state instead of pausing on a skeleton.
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: shouldRetry,
      networkMode: "always",
      // "always" turns this off by default; a failed page should recover when the network does.
      refetchOnReconnect: true,
    },
  },
});
const root = document.getElementById("root");
if (root) {
  // A render error caught by an error boundary (the router's error page) is reported too.
  createRoot(root, {
    onCaughtError: (error, info) => {
      console.error(error, info.componentStack);
      reportClientError("render", error);
    },
    onUncaughtError: (error) => {
      console.error(error);
      reportClientError("render", error);
    },
  }).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={createAppRouter()} />
      </QueryClientProvider>
    </StrictMode>,
  );
}
