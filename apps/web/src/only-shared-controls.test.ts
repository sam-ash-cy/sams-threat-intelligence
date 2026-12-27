import { expect, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";

const repo = join(import.meta.dir, "../../..");

/** The files under `folder`, tests left out, whose text has `pattern`, with how often. */
async function filesWith(pattern: RegExp, folder: string, files = "**/*.{ts,tsx}") {
  const found: Record<string, number> = {};
  for await (const file of new Glob(files).scan(join(repo, folder))) {
    if (/\.test\.|node_modules/.test(file)) continue;
    const text = await Bun.file(join(repo, folder, file)).text();
    const times = text.match(pattern)?.length ?? 0;
    if (times > 0) found[file] = times;
  }
  return found;
}

test("raw controls live only in ui/, so every page gets the same ones", async () => {
  const raw = await filesWith(
    /^\s*(?:return |[^*/\n]*[(>] ?)?<(?:table|button|select|input|textarea|details)(?=[\s>])/gm,
    "apps/web/src",
    "!(ui)/**/*.tsx",
  );
  expect(raw).toEqual({
    // File pickers behind a shared Button, and the field that catches spam robots.
    "pages/admin-site-settings.tsx": 1,
    "pages/following-page.tsx": 1,
    "pages/suggest-page.tsx": 1,
  });
});

test("only DataTable draws a table", async () => {
  const tables = await filesWith(/^\s*<table(?=[\s>])/gm, "apps/web/src");
  expect(Object.keys(tables).sort()).toEqual(["ui/data-table.tsx"]);
});

test("days and hours in milliseconds come from @sti/core", async () => {
  for (const folder of ["apps", "packages"]) {
    expect(
      await filesWith(/\b(?:86_?400_?000|3_?600_?000)\b/g, folder, "*/src/**/*.{ts,tsx}"),
    ).toEqual({});
  }
});
