import { expect, test } from "bun:test";
import { slugify } from "./slug.ts";

test.each([
  ["Languages & runtimes", "languages-runtimes"],
  ["PHP", "php"],
  ["  WordPress plugins ", "wordpress-plugins"],
  ["Café Ünïcode", "cafe-unicode"],
  ["laravel/framework", "laravel-framework"],
  ["---", ""],
])("slugify(%p) = %p", (input, slug) => {
  expect(slugify(input)).toBe(slug);
});
