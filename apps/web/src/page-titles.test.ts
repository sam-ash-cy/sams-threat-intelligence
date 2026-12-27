import "./test/register-dom.ts";
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ADMIN_PAGE_TITLES, FIXED_PAGE_TITLES } from "@sti/core";
import { createAppRouter } from "./app-router.tsx";
import { keepDomForThisFile } from "./test/keep-dom-for-this-file.ts";

keepDomForThisFile();

/** Only sends the visitor on to `/admin/matches`. */
const REDIRECTS = ["/admin/review"];

test("every fixed page has its title in @sti/core, and no title is left without a page", () => {
  const paths = Object.keys(createAppRouter().routesByPath).filter(
    (path) => !path.includes("$") && !REDIRECTS.includes(path),
  );
  expect(paths.sort()).toEqual(
    [...Object.keys(FIXED_PAGE_TITLES), ...Object.keys(ADMIN_PAGE_TITLES)].sort(),
  );
});

test("every page names its browser tab", () => {
  const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");
  const pages = new Set(read("app-router.tsx").match(/pages\/[a-z-]+\.tsx/g));
  expect(pages.size).toBeGreaterThan(20);
  expect([...pages].filter((file) => !read(file).includes("usePageTitle("))).toEqual([]);
  // The title is worked out in @sti/core, never written on the page.
  const own = readdirSync(join(import.meta.dir, "pages"))
    .filter((file) => file.endsWith(".tsx") && !file.includes(".test."))
    .filter((file) => /usePageTitle\(\s*["'`]/.test(read(`pages/${file}`)));
  expect(own).toEqual([]);
});
