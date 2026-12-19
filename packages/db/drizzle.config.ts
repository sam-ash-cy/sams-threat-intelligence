import { defineConfig } from "drizzle-kit";

// Generates SQL migrations from the TypeScript schema (ADR-0020). Run `bun run db:generate`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./packages/db/src/schema.ts",
  out: "./packages/db/migrations",
  strict: true,
  verbose: true,
});
