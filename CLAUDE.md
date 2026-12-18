# Working in this repository

Read `CONTEXT.md` (use its terms exactly) and the ADRs in `docs/adr/` before changing behaviour. To change a decision, add a new ADR that supersedes the old one.

## Commands

- Bun only, never npm/npx/node. If `bun` is missing from PATH: `export PATH="$HOME/.bun/bin:$PATH"`.
- `bun run check` before committing: lint, typecheck, all tests.
- `bun run lint:fix` formats and fixes lint. `bun test path/or/pattern` runs a subset.
- After editing `packages/db/src/schema.ts`: `bun run db:generate` and commit the new SQL migration.

## Conventions

- Tests sit beside the code: `foo.test.ts` (pure, no DB, no network) or `foo.db.test.ts` (uses `createTestDb()` from `@sti/db/testing`). Build test data with `@sti/testing` builders.
- Real network is blocked in tests; use recorded fixtures (ADR-0013, ADR-0021).
- `packages/core` stays runtime-neutral: no `Bun.*`, `node:*`, DOM or database imports there (ADR-0019).
- Security rules are in ADR-0022: secrets only via `loadEnv`/`Secret`, never logged; SQL only through Drizzle; untrusted input validated with zod.
- Never commit `.env` or secrets. Pin GitHub Actions by full commit SHA.
