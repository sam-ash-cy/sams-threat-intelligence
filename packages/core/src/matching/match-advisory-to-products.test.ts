import { describe, expect, test } from "bun:test";
import type { Identifier, MatchTier } from "@sti/core";
import {
  cpe,
  cveName,
  githubRepo,
  keyword,
  pkg,
  wordpressPlugin,
  wordpressTheme,
} from "@sti/testing";
import {
  type AdvisoryMatchInput,
  buildCatalogMatchIndex,
  type CatalogIdentifier,
  matchAdvisoryToProducts,
  matchKey,
} from "./match-advisory-to-products.ts";

/** A small Catalog: product IDs and identifier IDs as the database would give them. */
const PHP = 1;
const ELEMENTOR = 2;
const LARAVEL = 3;
const DRUPAL = 4;
const ROYAL = 5;
const NGINX = 6;
const OPENSSL_WATCH = 7;
const ASTRA = 8;
const DJANGO = 9;

let nextIdentifierId = 100;
const entry = (
  productId: number,
  identifier: Identifier,
  identifierId = nextIdentifierId++,
): CatalogIdentifier => ({
  identifierId,
  productId,
  identifier,
});

const CATALOG: CatalogIdentifier[] = [
  entry(PHP, githubRepo("php/php-src"), 1),
  entry(PHP, cveName("PHP Group", "PHP"), 2),
  entry(PHP, cpe("cpe:2.3:a:php:php"), 3),
  entry(ELEMENTOR, wordpressPlugin("elementor"), 4),
  entry(LARAVEL, pkg("Packagist", "laravel/framework"), 5),
  entry(LARAVEL, githubRepo("laravel/framework"), 6),
  entry(DRUPAL, pkg("Packagist", "drupal/core"), 7),
  entry(DRUPAL, cveName("Drupal", "Drupal core"), 8),
  entry(ROYAL, cveName("WP Royal", "Royal Elementor Addons and Templates"), 9),
  entry(NGINX, keyword("nginx"), 10),
  entry(OPENSSL_WATCH, keyword("OpenSSL"), 11),
  // A keyword shared by two keyword-only Products.
  entry(NGINX, keyword("reverse proxy"), 12),
  entry(OPENSSL_WATCH, keyword("reverse proxy"), 13),
  // Keywords on a Product that has other Identifiers are never used.
  entry(LARAVEL, keyword("laravel"), 14),
  entry(ASTRA, wordpressTheme("astra"), 15),
  entry(DJANGO, pkg("PyPI", "Django"), 16),
];
const index = buildCatalogMatchIndex(CATALOG);

const advisory = (input: Partial<AdvisoryMatchInput>): AdvisoryMatchInput => ({
  identifiers: [],
  references: [],
  title: "",
  description: "",
  ...input,
});

describe("the three tiers (ADR-0005)", () => {
  test.each<[string, AdvisoryMatchInput, [number, MatchTier, number][]]>([
    [
      "exact by package",
      advisory({ identifiers: [pkg("Packagist", "laravel/framework")] }),
      [[LARAVEL, "exact", 5]],
    ],
    [
      "exact by package, ignoring case",
      advisory({ identifiers: [pkg("packagist", "Laravel/Framework")] }),
      [[LARAVEL, "exact", 5]],
    ],
    [
      "exact by PyPI package, normalising separators",
      advisory({ identifiers: [pkg("PyPI", "django")] }),
      [[DJANGO, "exact", 16]],
    ],
    [
      "exact by CPE, whatever the version",
      advisory({ identifiers: [cpe("cpe:2.3:a:php:php:8.1.0:*:*:*:*:*:*:*")] }),
      [[PHP, "exact", 3]],
    ],
    [
      "exact by WordPress plugin slug",
      advisory({ identifiers: [wordpressPlugin("Elementor")] }),
      [[ELEMENTOR, "exact", 4]],
    ],
    [
      "exact by WordPress slug read from the CVE record's references",
      advisory({
        references: ["https://plugins.trac.wordpress.org/browser/elementor/tags/3.0/x.php"],
      }),
      [[ELEMENTOR, "exact", 4]],
    ],
    [
      "exact by WordPress theme from references",
      advisory({ references: ["https://wordpress.org/themes/astra/"] }),
      [[ASTRA, "exact", 15]],
    ],
    [
      "exact by GitHub repository",
      advisory({ identifiers: [githubRepo("PHP/php-src")] }),
      [[PHP, "exact", 1]],
    ],
    [
      "name by CVE vendor and product, normalised",
      advisory({ identifiers: [cveName("php group", "php")] }),
      [[PHP, "name", 2]],
    ],
    [
      "possible by keyword, for a keyword-only Product",
      advisory({ title: "Heap overflow in nginx resolver" }),
      [[NGINX, "possible", 10]],
    ],
    [
      "one Advisory can match several Products",
      advisory({
        identifiers: [pkg("Packagist", "drupal/core"), cveName("PHP Group", "PHP")],
      }),
      [
        [PHP, "name", 2],
        [DRUPAL, "exact", 7],
      ],
    ],
  ])("%s", (_name, input, expected) => {
    expect(
      matchAdvisoryToProducts(input, index).map((m) => [m.productId, m.tier, m.identifierId]),
    ).toEqual(expected);
  });

  test("a Product is matched once, at its best tier", () => {
    const matches = matchAdvisoryToProducts(
      advisory({
        identifiers: [
          cveName("PHP Group", "PHP"),
          cpe("cpe:2.3:a:php:php:8.1.0:*:*:*:*:*:*:*"),
          githubRepo("php/php-src"),
        ],
      }),
      index,
    );
    // Exact beats name; at the same tier the lowest Identifier ID is kept.
    expect(matches).toEqual([{ productId: PHP, tier: "exact", identifierId: 1 }]);
  });
});

describe("false-positive guards", () => {
  test.each<[string, AdvisoryMatchInput]>([
    [
      "names must be equal, not contained: Royal Addons for Elementor is not Elementor",
      advisory({ identifiers: [cveName("WP Royal", "Royal Addons for Elementor")] }),
    ],
    ["a vendor alone is not enough", advisory({ identifiers: [cveName("PHP Group", "PHP-FPM")] })],
    ["n/a names match nothing", advisory({ identifiers: [cveName("n/a", "n/a")] })],
    [
      "a package with a longer name",
      advisory({ identifiers: [pkg("Packagist", "laravel/framework-extra")] }),
    ],
    [
      "the same name in another ecosystem",
      advisory({ identifiers: [pkg("npm", "laravel/framework")] }),
    ],
    [
      "a CPE for a different product from the same vendor",
      advisory({ identifiers: [cpe("cpe:2.3:a:php:php_imap:1.0:*:*:*:*:*:*:*")] }),
    ],
    [
      "a plugin slug that only contains the watched slug",
      advisory({ references: ["https://wordpress.org/plugins/elementor-pro/"] }),
    ],
    [
      "a WordPress link on a look-alike host",
      advisory({ references: ["https://wordpress.org.evil.example/plugins/elementor/"] }),
    ],
    ["a keyword inside a longer word", advisory({ title: "Bug in nginxparser and libopenssl3" })],
    ["keywords of Products with other Identifiers", advisory({ title: "Something about laravel" })],
    ["a theme slug is not a plugin slug", advisory({ identifiers: [wordpressTheme("elementor")] })],
  ])("%s", (_name, input) => {
    expect(matchAdvisoryToProducts(input, index)).toEqual([]);
  });

  test("names never match just because a Product name appears in the description", () => {
    expect(
      matchAdvisoryToProducts(
        advisory({ description: "Affects Elementor and PHP and Drupal." }),
        index,
      ),
    ).toEqual([]);
  });
});

describe("keywords", () => {
  test("a keyword shared by two Products matches both as possible", () => {
    const matches = matchAdvisoryToProducts(
      advisory({ description: "A flaw when used behind a Reverse-Proxy." }),
      index,
    );
    expect(matches).toEqual([
      { productId: NGINX, tier: "possible", identifierId: 12 },
      { productId: OPENSSL_WATCH, tier: "possible", identifierId: 13 },
    ]);
  });

  test("a keyword-only Product can match beside an exact match for another Product", () => {
    const matches = matchAdvisoryToProducts(
      advisory({
        identifiers: [pkg("Packagist", "laravel/framework")],
        title: "Laravel behind nginx",
      }),
      index,
    );
    expect(matches.map((m) => [m.productId, m.tier])).toEqual([
      [LARAVEL, "exact"],
      [NGINX, "possible"],
    ]);
  });

  test("an empty Catalog matches nothing", () => {
    expect(
      matchAdvisoryToProducts(advisory({ title: "nginx" }), buildCatalogMatchIndex([])),
    ).toEqual([]);
  });
});

test("matchKey treats equal packages as equal", () => {
  expect(matchKey(pkg("PyPI", "Foo_Bar.baz"))).toBe(matchKey(pkg("pypi", "foo-bar-baz")));
  expect(matchKey(pkg("npm", "Foo_Bar"))).not.toBe(matchKey(pkg("npm", "foo-bar")));
});
