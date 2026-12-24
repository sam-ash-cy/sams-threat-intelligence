import { expect, test } from "bun:test";
import { packageFromPurl } from "./package-from-purl.ts";

test.each([
  ["pkg:npm/%40angular/core@17.0.0", { ecosystem: "npm", name: "@angular/core" }],
  ["pkg:pypi/django@4.2", { ecosystem: "PyPI", name: "django" }],
  [
    "pkg:maven/org.apache.logging.log4j/log4j-core@2.14.1",
    {
      ecosystem: "Maven",
      name: "org.apache.logging.log4j:log4j-core",
    },
  ],
  [
    "pkg:golang/github.com/gin-gonic/gin@v1.9.0",
    { ecosystem: "Go", name: "github.com/gin-gonic/gin" },
  ],
  ["pkg:composer/laravel/framework", { ecosystem: "Packagist", name: "laravel/framework" }],
])("reads %s", (purl, expected) => {
  expect(packageFromPurl(purl)).toEqual(expected);
});

test.each(["pkg:deb/debian/openssl@3.0", "not a purl", "pkg:npm/%E0%A4%A", "pkg:npm/"])(
  "gives null for %s",
  (purl) => {
    expect(packageFromPurl(purl)).toBeNull();
  },
);
