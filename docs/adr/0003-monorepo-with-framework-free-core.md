# One repository, with a core package that knows no web framework

All code lives in one repository using npm workspaces: `apps/server`, `apps/web`, `packages/core`, and later `apps/mobile`. The domain model, Source adapters, matching and storage live in `packages/core`, which imports no web framework, so the same code runs in the server, a command-line script, a test or a serverless function unchanged. The apps depend on core; core depends on none of them.

npm workspaces were chosen over pnpm or Turborepo because they come with Node and the repository is small. Switch if installs or builds become slow.
