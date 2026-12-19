import { describe, expect, test } from "bun:test";
import { cpe, cveName, githubRepo, keyword, pkg, wordpressPlugin } from "@sti/testing";
import {
  describeIdentifier,
  IDENTIFIER_KINDS,
  identifierKey,
  matchTierFor,
  normaliseName,
} from "./identifier.ts";

describe("matchTierFor", () => {
  test.each([
    ["package", "exact"],
    ["cpe", "exact"],
    ["wordpress-plugin", "exact"],
    ["wordpress-theme", "exact"],
    ["github-repo", "exact"],
    ["cve-name", "name"],
    ["keyword", "possible"],
  ] as const)("%s is %s", (kind, tier) => {
    expect(matchTierFor(kind)).toBe(tier);
  });

  test("every kind has a tier", () => {
    for (const kind of IDENTIFIER_KINDS) expect(matchTierFor(kind)).toBeString();
  });
});

describe("normaliseName", () => {
  test.each([
    ["PHP Group", "php group"],
    ["  php   GROUP ", "php group"],
    ["Drupal-core", "drupal core"],
    ["Royal Addons for Elementor", "royal addons for elementor"],
    ["Ｐｈｐ", "php"],
    ["!!!", ""],
  ])("%p -> %p", (input, expected) => {
    expect(normaliseName(input)).toBe(expected);
  });

  test("never makes a longer name equal a shorter one (ADR-0005)", () => {
    expect(normaliseName("Royal Addons for Elementor")).not.toBe(normaliseName("Elementor"));
  });
});

describe("identifierKey", () => {
  test.each([
    [pkg("Packagist", "laravel/framework"), "Packagist:laravel/framework"],
    [cpe("CPE:2.3:a:PHP:php"), "cpe:2.3:a:php:php"],
    [wordpressPlugin("Elementor"), "elementor"],
    [githubRepo("PHP/php-src"), "php/php-src"],
    [cveName("PHP Group", "PHP"), "php group/php"],
    [keyword(" WordPress "), "wordpress"],
  ])("%o -> %s", (identifier, key) => {
    expect(identifierKey(identifier)).toBe(key);
  });

  test("cve-name pairs written differently share a key", () => {
    expect(identifierKey(cveName("Drupal", "Drupal core"))).toBe(
      identifierKey(cveName("drupal", "drupal-core")),
    );
  });
});

test("describeIdentifier is readable", () => {
  expect(describeIdentifier(pkg("npm", "left-pad"))).toBe("package npm/left-pad");
  expect(describeIdentifier(cveName("PHP Group", "PHP"))).toBe("cve-name PHP Group / PHP");
  expect(describeIdentifier(cpe("cpe:2.3:a:php:php"))).toBe("cpe cpe:2.3:a:php:php");
});
