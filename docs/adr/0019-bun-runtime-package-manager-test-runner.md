# Bun as runtime, package manager and test runner

Status: Accepted. Supersedes the runtime and tooling parts of ADR-0002 (Node) and ADR-0003 (npm workspaces). TypeScript everywhere and the framework-free core stay.

Everything that runs on our machines or servers runs on **Bun** (pinned in `package.json` `packageManager`, currently 1.5.0): the API server, the Sync worker, scripts and tests. One tool replaces Node, npm, a TypeScript runner and a test framework:

- **Runtime.** Bun runs TypeScript directly, so workspace packages export their `src/*.ts` and there is no build step for server code. The server (a later wave) uses Hono on `Bun.serve`; Hono targets Bun natively, so ADR-0001's choice of Hono stands. The long-running process of ADR-0001 is a Bun process.
- **Package manager.** Bun workspaces (`apps/*`, `packages/*`) with a committed text `bun.lock`. CI installs with `bun install --frozen-lockfile`. Dependency install scripts do not run unless listed in `trustedDependencies`, which is empty (ADR-0022).
- **Test runner.** `bun test`, which runs thousands of files quickly, in parallel and sharded by recorded timings (ADR-0021).
- **Built-ins we use instead of dependencies.** `Bun.YAML` parses catalog files, `Bun.sql` is the hosted Postgres client (ADR-0020), `Bun.password` hashes the Admin password with argon2id (ADR-0022), and `Bun.CryptoHasher` hashes. Fewer dependencies is a smaller supply chain.
- **Lint and format: Biome.** One fast tool with one config (`biome.json`) instead of ESLint plus Prettier and their plugins. It covers the rules that matter here (no focused tests, no `dangerouslySetInnerHTML`, `import type`). Revisit only if a needed lint rule exists only for ESLint.
- **Type checking: `tsc --noEmit`** with a strict shared `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `moduleResolution: bundler`). Bun strips types without checking them, so `bun run typecheck` runs in CI.

## Where Bun-only APIs may appear

`packages/core` must stay runtime-neutral, because the website (a browser bundle) and a future React Native app import it. Bun APIs are used only in `packages/db`, `apps/server`, scripts and tests. `apps/web` is built with Vite (ADR-0016), run by Bun.

## Considered options

- **Node 22 with npm, tsx and Vitest** (the previous plan). Works, but is four tools to configure and keep in step, and slower installs and test runs.
- **pnpm with Node.** Better installs than npm, but still needs a TS runner and a test framework.
- **Deno.** Also all-in-one, but npm compatibility and the ecosystem around Drizzle, PGlite and Hono are smoother on Bun today.

## Consequences

- Contributors install Bun only. CI uses `oven-sh/setup-bun` with the version from `package.json`.
- Bun moves fast. The version is pinned and upgraded deliberately, with the full test suite as the gate.
- If a dependency ever misbehaves on Bun, the code is ordinary TypeScript and ESM, so moving the server back to Node is a contained change: the database client (ADR-0020) and the few `Bun.*` calls in `packages/db` and the server.

## Security

See ADR-0022: frozen lockfile installs, blocked install scripts, and secrets read from the environment (Bun loads `.env` automatically; it is gitignored).
