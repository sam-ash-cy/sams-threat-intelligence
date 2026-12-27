# Working in this repository

Read `CONTEXT.md` (use its terms exactly) and `docs/architecture.md` ("Key decisions") before changing behaviour. To change a decision, update its line there in the same PR.

## Commands

- Bun only, never npm/npx/node. If `bun` is missing from PATH: `export PATH="$HOME/.bun/bin:$PATH"`.
- `bun run check` before committing: lint, typecheck, all tests.
- `bun run lint:fix` formats and fixes lint. `bun test path/or/pattern` runs a subset.
- After editing `packages/db/src/schema.ts`: `bun run db:generate` and commit the new SQL migration.

## Conventions

- Name every file and function for what it does (`load-catalog-into-db.ts`, `matchTierFor`), not for its kind (`utils.ts`, `client.ts`). `docs/folder-structure.md` lists every folder and `docs/pages.md` every page: update them when you add one.
- `bun run site:up` must keep working: CI builds the Docker site and checks its pages.
- **One shared piece, no duplicates**, across the website, server, packages and scripts. Look for an existing component, style or helper first (`docs/ui/component-catalog.md` lists the website's). The second time something is needed, move it into one shared piece; for a small difference, add an option to it. The same goes for constants and code that does the same job under another name: one function or constant, imported.
- Pages only put `apps/web/src/ui` components together. Raw `<table>`, `<button>`, `<select>`, `<input>`, `<textarea>` and `<details>` live only in `ui/`; `only-shared-controls.test.ts` checks it.
- A page's tab title and meta come from one place: `packages/core/src/site/page-titles.ts` for the title, `apps/server/src/seo/read-page-head.ts` for the description. A new fixed page without both fails the type check or `page-titles.test.ts`.
- Tests sit beside the code: `foo.test.ts` (pure, no DB, no network) or `foo.db.test.ts` (uses `createTestDb()` from `@sti/db/testing`). Build test data with `@sti/testing` builders.
- Real network is blocked in tests; use recorded fixtures.
- `packages/core` stays runtime-neutral: no `Bun.*`, `node:*`, DOM or database imports there.
- Security rules are in `docs/security.md`: secrets only via `loadEnv`/`Secret`, never logged; SQL only through Drizzle; untrusted input validated with zod.
- Never commit `.env` or secrets. Pin GitHub Actions by full commit SHA.
