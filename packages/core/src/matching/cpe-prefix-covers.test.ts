import { expect, test } from "bun:test";
import { cpeComponents, cpePrefixCovers } from "./cpe-prefix-covers.ts";

test.each([
  ["cpe:2.3:a:php:php", "cpe:2.3:a:php:php:8.1.0:*:*:*:*:*:*:*", true],
  ["cpe:2.3:a:php:php", "cpe:2.3:a:php:php:*:*:*:*:*:*:*:*", true],
  ["cpe:2.3:a:php:php", "CPE:2.3:A:PHP:PHP:8.1.0:*:*:*:*:*:*:*", true],
  ["cpe:2.3:a:php:php:8.1.0", "cpe:2.3:a:php:php:8.1.0:*:*:*:*:*:*:*", true],
  ["cpe:2.3:a:php:php:8.1.0", "cpe:2.3:a:php:php:8.2.0:*:*:*:*:*:*:*", false],
  [
    "cpe:2.3:a:wordpress:wordpress",
    "cpe:2.3:a:wordpress:wordpress_importer:*:*:*:*:*:*:*:*",
    false,
  ],
  ["cpe:2.3:a:php:php", "cpe:2.3:a:phpmyadmin:phpmyadmin:5.0:*:*:*:*:*:*:*", false],
  ["cpe:2.3:a:php:php", "cpe:2.3:o:php:php:8.1.0:*:*:*:*:*:*:*", false],
  ["cpe:2.3:a:*:php", "cpe:2.3:a:anyone:php:1:*:*:*:*:*:*:*", true],
  ["cpe:2.3:a:vendor:a\\:b", "cpe:2.3:a:vendor:a\\:b:1:*:*:*:*:*:*:*", true],
  ["cpe:2.3:a:vendor:a\\:b", "cpe:2.3:a:vendor:a:b:*:*:*:*:*:*:*", false],
  ["cpe:2.3:a:php:php", "not a cpe", false],
  ["cpe:/a:php:php", "cpe:2.3:a:php:php:8.1.0:*:*:*:*:*:*:*", false],
  ["cpe:2.3:a:php:php:8:*:*:*:*:*:*:*:extra", "cpe:2.3:a:php:php:8:*:*:*:*:*:*:*", false],
])("%s covers %s: %p", (catalog, advisory, expected) => {
  expect(cpePrefixCovers(catalog, advisory)).toBe(expected);
});

test("cpeComponents needs part, vendor and product", () => {
  expect(cpeComponents("cpe:2.3:a:php")).toBeNull();
  expect(cpeComponents("cpe:2.3:a:php:php")).toEqual(["a", "php", "php"]);
});
