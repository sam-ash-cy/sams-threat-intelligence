# @sti/web

The website (ADR-0016): React and Vite, TanStack Router (filters kept in the URL) and TanStack Query, Tailwind on the ADR-0016 tokens, Radix and cmdk for the menu and the search palette. It reads only our own API under `/api` (ADR-0001, ADR-0029) and checks every response with the zod contract in `@sti/core`. It may import types and pure functions from `@sti/core`, never from `@sti/db`.

- `bun run web:dev`: live reload on http://localhost:5173, sending `/api` to `bun run dev` on :3000.
- `bun run web:build`: writes `dist/`, which `apps/server` serves (and the Docker image builds).
- Tests: `bun test apps/web`. Each test file imports `src/test/register-dom.ts` first and calls `keepDomForThisFile()`, so only website tests see a DOM. `renderAppAt(url, api)` renders the whole site with a fake `/api`.

Pages: Latest (`/`), Categories (`/categories`, `/categories/:slug`), Product (`/products/:slug`), Advisory (`/advisories/:id`), Following (`/following`, kept in the browser) and About (`/about`). Suggest and Admin come in later waves. Every file is listed in the root README's "Where everything is".
