import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `bun run web:dev` serves the site on :5173 and sends /api to the server on :3000
// (`bun run dev`). `bun run web:build` writes dist/, which the server serves.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { "/api": "http://127.0.0.1:3000" } },
});
