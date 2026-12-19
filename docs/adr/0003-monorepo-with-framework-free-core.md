# One repository, with a core package that knows no web framework

Status: Partly superseded by ADR-0019 (Bun workspaces replace npm workspaces). The framework-free core stands.

All code lives in one repository using npm workspaces: `apps/server`, `apps/web`, `packages/core`, and later `apps/mobile`. The domain model, Source adapters, matching and storage live in `packages/core`, which imports no web framework, so the same code runs in the server, a command-line script, a test or a serverless function unchanged. The apps depend on core; core depends on none of them.

npm workspaces were chosen over pnpm or Turborepo because they come with Node and the repository is small. Switch if installs or builds become slow.

## Security

`packages/core` never reads environment variables or secrets itself; the server passes configuration in. This keeps keys out of anything the website or a native app could bundle (ADR-0010, ADR-0022).
