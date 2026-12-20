import { describe, expect, test } from "bun:test";
import { aCatalog, aCategory, aProduct, cpe, cveName, keyword, pkg } from "@sti/testing";
import { CatalogError, parseCatalog } from "./validate-catalog.ts";

/** Runs the parser and returns its issues as "at: message" lines. */
function problems(raw: unknown): string[] {
  try {
    parseCatalog(raw, "test.yaml");
  } catch (error) {
    if (error instanceof CatalogError) return error.issues.map((i) => `${i.at}: ${i.message}`);
    throw error;
  }
  return [];
}

const cms = aCategory().named("CMS");

describe("parseCatalog: valid files", () => {
  test("round-trips a Catalog written by the builders", () => {
    const built = aCatalog()
      .withCategory(cms)
      .withProduct(
        aProduct()
          .named("Drupal")
          .inCategories("cms")
          .withIdentifier(pkg("Packagist", "drupal/core"), cveName("Drupal", "Drupal core"))
          .withFeed("https://www.drupal.org/security/rss.xml"),
      );
    expect(parseCatalog(built.toFile())).toEqual(built.build());
  });

  test("derives slugs from names and defaults empty lists", () => {
    const catalog = parseCatalog({
      categories: [{ name: "Languages & runtimes" }],
      products: [{ name: "PHP" }],
    });
    expect(catalog.categories).toEqual([
      { name: "Languages & runtimes", slug: "languages-runtimes", watchAll: [] },
    ]);
    expect(catalog.products).toEqual([
      { name: "PHP", slug: "php", categories: [], identifiers: [], feeds: [] },
    ]);
  });

  test("normalises Identifiers as it reads them", () => {
    const [product] = parseCatalog({
      products: [
        {
          name: "X",
          identifiers: [{ cpe: "CPE:2.3:A:Vendor:Product" }, { "wordpress-plugin": "Elementor" }],
        },
      ],
    }).products;
    expect(product?.identifiers).toEqual([
      { kind: "cpe", cpe: "cpe:2.3:a:vendor:product" },
      { kind: "wordpress-plugin", slug: "elementor" },
    ]);
  });

  test("expands a keywords entry into one Identifier per keyword", () => {
    const [product] = parseCatalog({
      products: [{ name: "Obscure", identifiers: [{ keywords: ["obscure cms", "obscurecms"] }] }],
    }).products;
    expect(product?.identifiers).toEqual([keyword("obscure cms"), keyword("obscurecms")]);
  });

  test("drops repeated Identifiers, Categories and feeds within one Product", () => {
    const [product] = parseCatalog({
      categories: [{ name: "CMS" }],
      products: [
        {
          name: "X",
          categories: ["CMS", "CMS"],
          identifiers: [{ cpe: "cpe:2.3:a:x:x" }, { cpe: "CPE:2.3:a:x:x" }],
          feeds: ["https://x.example.org/feed", "https://x.example.org/feed"],
        },
      ],
    }).products;
    expect(product?.categories).toEqual(["cms"]);
    expect(product?.identifiers).toHaveLength(1);
    expect(product?.feeds).toHaveLength(1);
  });

  test("watch-all marks a Category to watch WordPress plugins or themes in full (ADR-0027)", () => {
    const built = aCatalog().withCategory(
      aCategory().named("WordPress plugins").watchingAll("wordpress-plugin"),
      aCategory().named("WordPress themes").watchingAll("wordpress-theme"),
      cms,
    );
    expect(parseCatalog(built.toFile())).toEqual(built.build());
    const catalog = parseCatalog({
      categories: [
        { name: "Both", "watch-all": ["wordpress-theme", "wordpress-plugin", "wordpress-theme"] },
      ],
    });
    expect(catalog.categories[0]?.watchAll).toEqual(["wordpress-plugin", "wordpress-theme"]);
  });

  test("accepts an empty file", () => {
    expect(parseCatalog(null)).toEqual({ categories: [], products: [] });
  });
});

describe("parseCatalog: errors point at the bad entry", () => {
  test("unknown Category", () => {
    expect(problems({ products: [{ name: "PHP", categories: ["Langs"] }] })).toEqual([
      'products[0] "PHP" > categories[0]: unknown Category "Langs"; add it under categories first',
    ]);
  });

  test("unknown Identifier kind", () => {
    expect(problems({ products: [{ name: "PHP", identifiers: [{ cpee: "x" }] }] })).toEqual([
      'products[0] "PHP" > identifiers[0] > cpee: unknown Identifier kind; expected one of package, cpe, wordpress-plugin, wordpress-theme, github-repo, cve-name, keywords',
    ]);
  });

  test("an Identifier entry with two kinds", () => {
    const [problem] = problems({
      products: [
        { name: "PHP", identifiers: [{ cpe: "cpe:2.3:a:php:php", "github-repo": "a/b" }] },
      ],
    });
    expect(problem).toBe(
      'products[0] "PHP" > identifiers[0]: must have exactly one kind, found cpe, github-repo',
    );
  });

  test("a malformed value names the field inside the Identifier", () => {
    expect(
      problems({
        products: [{ name: "Laravel", identifiers: [{ package: { ecosystem: "Packagist" } }] }],
      }),
    ).toEqual([
      'products[0] "Laravel" > identifiers[0] > package > name: Invalid input: expected string, received undefined',
    ]);
  });

  test.each([
    [{ cpe: "cpe:2.3:a:php" }, "cpe"],
    [{ cpe: "php" }, "cpe"],
    [{ "github-repo": "php-src" }, "github-repo"],
    [{ "wordpress-plugin": "../etc" }, "wordpress-plugin"],
    [{ "cve-name": { vendor: "!!", product: "PHP" } }, "cve-name > vendor"],
    [{ keywords: [] }, "keywords"],
  ])("rejects %o", (entry, field) => {
    const [problem] = problems({ products: [{ name: "P", identifiers: [entry] }] });
    expect(problem).toStartWith(`products[0] "P" > identifiers[0] > ${field}: `);
  });

  test("feeds must be public https URLs (ADR-0022)", () => {
    expect(problems({ products: [{ name: "P", feeds: ["http://p.example.org/feed"] }] })).toEqual([
      'products[0] "P" > feeds[0]: feed URL must use https',
    ]);
    expect(problems({ products: [{ name: "P", feeds: ["https://10.0.0.1/feed"] }] })).toHaveLength(
      1,
    );
  });

  test("watch-all takes only the WordPress plugin and theme kinds", () => {
    expect(problems({ categories: [{ name: "Web", "watch-all": ["cpe"] }] })).toEqual([
      'categories[0] "Web" > watch-all[0]: must be one of wordpress-plugin, wordpress-theme: only these kinds can be watched in full',
    ]);
    expect(
      problems({ categories: [{ name: "Web", "watch-all": "wordpress-plugin" }] }),
    ).toHaveLength(1);
  });

  test("unknown keys are errors, so typos never drop data", () => {
    expect(problems({ products: [{ name: "PHP", identifer: [] }] })).toEqual([
      'products[0] "PHP": Unrecognized key: "identifer"',
    ]);
  });

  test("keywords cannot be combined with other Identifiers (ADR-0005)", () => {
    expect(
      problems({
        products: [{ name: "P", identifiers: [{ cpe: "cpe:2.3:a:p:p" }, { keywords: ["p"] }] }],
      }),
    ).toEqual([
      'products[0] "P" > identifiers: keywords are only allowed on a Product with no other Identifier (ADR-0005)',
    ]);
  });

  test("keywords need letters or digits", () => {
    expect(
      problems({ products: [{ name: "P", identifiers: [{ keywords: ["ok", "+++"] }] }] }),
    ).toEqual(['products[0] "P" > identifiers[0] > keywords[1]: must contain letters or digits']);
  });

  test("two different entries that normalise to one key are an error, not a silent drop", () => {
    expect(
      problems({ products: [{ name: "P", identifiers: [{ keywords: ["C++", "C#"] }] }] }),
    ).toEqual([
      'products[0] "P" > identifiers: keyword "C#" is the same as keyword "C++" after normalising; keep one',
    ]);
    expect(
      problems({
        products: [
          {
            name: "P",
            identifiers: [
              { "cve-name": { vendor: "PHP Group", product: "PHP" } },
              { "cve-name": { vendor: "php group", product: "php" } },
            ],
          },
        ],
      }),
    ).toHaveLength(1);
  });

  test("an Identifier can belong to only one Product", () => {
    const catalog = aCatalog()
      .withProduct(aProduct().named("A").withIdentifier(cpe("cpe:2.3:a:x:x")))
      .withProduct(aProduct().named("B").withIdentifier(cpe("cpe:2.3:a:x:x")));
    expect(problems(catalog.toFile())).toEqual([
      'products[1] "B" > identifiers: cpe cpe:2.3:a:x:x already belongs to Product "A"',
    ]);
  });

  test("Products sharing a keyword is fine", () => {
    const catalog = aCatalog()
      .withProduct(aProduct().named("A").withIdentifier(keyword("shared")))
      .withProduct(aProduct().named("B").withIdentifier(keyword("shared")));
    expect(problems(catalog.toFile())).toEqual([]);
  });

  test("duplicate names, slugs and feeds", () => {
    expect(
      problems({
        categories: [{ name: "CMS" }, { name: "CMS" }, { name: "C M S", slug: "cms" }],
        products: [
          { name: "PHP", feeds: ["https://php.example.org/feed"] },
          { name: "php", feeds: ["https://php.example.org/feed"] },
          { name: "PHP 2", feeds: ["https://PHP.example.org/feed"] },
        ],
      }),
    ).toEqual([
      'categories[1] "CMS": duplicate Category name',
      'categories[2] "C M S": duplicate Category slug "cms"',
      'products[1] "php": slug "php" is already used by Product "PHP"',
      'products[1] "php" > feeds: feed https://php.example.org/feed already belongs to Product "PHP"; a feed has one owner (ADR-0012)',
      'products[2] "PHP 2" > feeds: feed https://PHP.example.org/feed already belongs to Product "php"; a feed has one owner (ADR-0012)',
    ]);
  });

  test("a name that yields no slug", () => {
    expect(problems({ products: [{ name: "!!!" }] })).toEqual(['products[0] "!!!": needs a slug']);
  });

  test("reports every problem at once and names the file", () => {
    let error: unknown;
    try {
      parseCatalog({ products: [{ name: "" }, { name: "Q", categories: ["Nope"] }] }, "bad.yaml");
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(CatalogError);
    expect((error as CatalogError).message).toStartWith("bad.yaml: 1 problem in catalog");
    expect(problems({ products: [{ name: "" }, { name: 3 }] })).toHaveLength(2);
  });
});
