import { describe, expect, test } from "bun:test";
import { aCatalog, aCategory, aProduct, cpe, cveName, keyword, pkg } from "@sti/testing";
import { catalogToFile } from "./catalog-to-file.ts";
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
    // An old-style entry: products kind, top-level, and active once it has content (settled at import).
    expect(catalog.categories).toEqual([
      {
        name: "Languages & runtimes",
        slug: "languages-runtimes",
        watchAll: [],
        kind: "products",
        description: null,
        icon: null,
        seoTitle: null,
        seoDescription: null,
        active: null,
        featured: false,
        section: false,
        position: 0,
        filter: null,
        links: [],
        feeds: [],
        parents: [],
        related: [],
        keepsDatabaseParents: true,
        keepsDatabaseRelated: true,
      },
    ]);
    expect(catalog.products).toEqual([
      {
        name: "PHP",
        slug: "php",
        categories: [],
        identifiers: [],
        feeds: [],
        vendor: null,
        description: null,
        website: null,
      },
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

  test("watch-all marks a Category to watch WordPress plugins or themes in full", () => {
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
    expect(parseCatalog(null)).toEqual({ categories: [], products: [], vendors: [] });
  });
});

describe("parseCatalog: errors point at the bad entry", () => {
  test("a Category name with no slug", () => {
    expect(problems({ products: [{ name: "PHP", categories: ["&&"] }] })).toEqual([
      'products[0] "PHP" > categories[0]: Category "&&" needs a slug',
    ]);
  });

  test("unknown Identifier kind", () => {
    expect(problems({ products: [{ name: "PHP", identifiers: [{ cpee: "x" }] }] })).toEqual([
      'products[0] "PHP" > identifiers[0] > cpee: unknown Identifier kind; expected one of package, cpe, wordpress-plugin, wordpress-theme, github-repo, cve-name, endoflife-date, keywords',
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

  test("feeds must be public https URLs", () => {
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

  test("keywords cannot be combined with other Identifiers", () => {
    expect(
      problems({
        products: [{ name: "P", identifiers: [{ cpe: "cpe:2.3:a:p:p" }, { keywords: ["p"] }] }],
      }),
    ).toEqual([
      'products[0] "P" > identifiers: keywords are only allowed on a Product with no other Identifier',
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
      'products[1] "php" > feeds: feed https://php.example.org/feed already belongs to Product "PHP"; a feed has one owner',
      'products[2] "PHP 2" > feeds: feed https://PHP.example.org/feed already belongs to Product "php"; a feed has one owner',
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

describe("parseCatalog: the Category tree and kinds", () => {
  const file = {
    categories: [
      { name: "Standards", kind: "directory", icon: "scale", featured: true, section: true },
      {
        name: "NIST CSF",
        kind: "directory",
        parents: [{ name: "Standards", position: 2 }],
        related: ["SQL Injection"],
        description: "The NIST Cybersecurity Framework.",
        links: [{ label: "NIST CSF", url: "https://www.nist.gov/cyberframework" }],
        "seo-title": "NIST CSF",
        "seo-description": "What the NIST Cybersecurity Framework is.",
      },
      { name: "SQL Injection", kind: "advisory-filter", filter: { cwe: [89] } },
    ],
  };

  test("reads kinds, parents with positions, related Categories, text and links", () => {
    const [standards, csf, sqli] = parseCatalog(file).categories;
    expect(standards).toMatchObject({
      kind: "directory",
      icon: "scale",
      featured: true,
      section: true,
    });
    // Left out, `active` is settled at import from the content.
    expect(standards?.active).toBeNull();
    expect(csf).toMatchObject({
      parents: [{ slug: "standards", position: 2 }],
      related: ["sql-injection"],
      seoTitle: "NIST CSF",
    });
    expect(sqli).toMatchObject({ filter: { cwe: [89] }, parents: [] });
  });

  test("writes back to a file that reads the same", () => {
    const catalog = parseCatalog(file);
    expect(parseCatalog(catalogToFile(catalog))).toEqual(catalog);
  });

  test("a Category the file names but does not declare is referred to by its slug, for the import to find", () => {
    const catalog = parseCatalog({
      categories: [{ name: "A", parents: [{ name: "Big Section", position: 2 }], related: ["C"] }],
      products: [{ name: "P", categories: ["A", "Web Servers"] }],
    });
    expect(catalog.categories.map((c) => c.name)).toEqual(["A"]);
    expect(catalog.categories[0]).toMatchObject({
      parents: [{ slug: "big-section", position: 2 }],
      related: ["c"],
    });
    expect(catalog.products[0]?.categories).toEqual(["a", "web-servers"]);
  });

  test("marks a Category that leaves parents out, so the import keeps its parents", () => {
    const catalog = parseCatalog({
      categories: [{ name: "S", section: true }, { name: "A" }, { name: "B", parents: [] }],
    });
    expect(catalog.categories.map((c) => c.keepsDatabaseParents)).toEqual([
      undefined,
      true,
      undefined,
    ]);
  });

  test("marks a Category that leaves related out, so the import keeps its related Categories", () => {
    const catalog = parseCatalog({ categories: [{ name: "A" }, { name: "B", related: [] }] });
    expect(catalog.categories.map((c) => c.keepsDatabaseRelated)).toEqual([true, undefined]);
  });

  test("refuses a fourth level and cycles", () => {
    const under = (name: string, parent: string) => ({ name, parents: [{ name: parent }] });
    expect(
      problems({ categories: [{ name: "A" }, under("B", "A"), under("C", "B"), under("D", "C")] }),
    ).toEqual(['categories[3] "D": is 4 levels deep; Categories nest at most 3 deep']);
    expect(problems({ categories: [under("A", "B"), under("B", "A")] })).toEqual([
      'categories[0] "A": parents form a cycle: a > b > a',
    ]);
  });

  test("sections keep their place in the file, or the position they name", () => {
    const catalog = parseCatalog({
      categories: [
        { name: "Zeta", section: true },
        { name: "Leaf" },
        { name: "Alpha", section: true },
        { name: "Moved", section: true, position: 7 },
      ],
    });
    expect(catalog.categories.map((c) => [c.name, c.position])).toEqual([
      ["Zeta", 0],
      ["Leaf", 0],
      ["Alpha", 1],
      ["Moved", 7],
    ]);
    expect(
      problems({
        categories: [
          { name: "S", section: true },
          { name: "A", position: 1 },
        ],
      }),
    ).toEqual(['categories[1] "A" > position: only a section has a position']);
  });

  test("a section has no parent", () => {
    expect(
      problems({
        categories: [{ name: "A" }, { name: "B", section: true, parents: [{ name: "A" }] }],
      }),
    ).toEqual(['categories[1] "B" > parents: a section has no parent']);
  });

  test("a filter only on advisory-filter, watch-all only on products", () => {
    expect(
      problems({
        categories: [
          { name: "A", filter: { cwe: [89] } },
          { name: "B", kind: "feed", "watch-all": ["wordpress-plugin"] },
        ],
      }),
    ).toEqual([
      'categories[0] "A" > filter: only an advisory-filter Category has a filter',
      'categories[1] "B" > watch-all: only a products Category can watch all',
    ]);
  });

  test("a filter is closed: an unknown field or a bad value is refused", () => {
    expect(
      problems({
        categories: [
          { name: "A", kind: "advisory-filter", filter: { sql: "1=1" } },
          { name: "B", kind: "advisory-filter", filter: { cwe: ["89"] } },
        ],
      }),
    ).toEqual([
      'categories[0] "A" > filter: Unrecognized key: "sql"',
      'categories[0] "A" > filter: needs at least one clause',
      'categories[1] "B" > filter > cwe[0]: Invalid input: expected number, received string',
    ]);
  });

  test("links must be https and icons from the allow-list", () => {
    expect(
      problems({
        categories: [
          { name: "A", icon: "rocket", links: [{ label: "x", url: "http://example.org/" }] },
        ],
      }),
    ).toEqual([
      'categories[0] "A" > icon: must be one of the icons the site bundles',
      'categories[0] "A" > links[0] > url: link URL must use https',
    ]);
  });
});

describe("parseCatalog: Vendors", () => {
  test("reads a Vendor with its names, and a Product's vendor, description and website", () => {
    const catalog = parseCatalog({
      vendors: [
        {
          name: "Fortinet",
          website: "https://www.fortinet.com",
          "security-url": "https://www.fortiguard.com/psirt",
          "cpe-vendors": ["Fortinet"],
          "cve-vendors": ["Fortinet, Inc."],
        },
      ],
      products: [
        {
          name: "FortiOS",
          vendor: "fortinet",
          description: "Fortinet's firewall OS.",
          website: "https://www.fortinet.com/products/fortigate/fortios",
        },
      ],
    });
    expect(catalog.vendors).toEqual([
      {
        name: "Fortinet",
        slug: "fortinet",
        description: null,
        website: "https://www.fortinet.com",
        securityUrl: "https://www.fortiguard.com/psirt",
        names: [
          { kind: "cpe-vendor", value: "fortinet" },
          { kind: "cve-vendor", value: "Fortinet, Inc." },
        ],
      },
    ]);
    expect(catalog.products[0]).toMatchObject({
      vendor: "fortinet",
      description: "Fortinet's firewall OS.",
    });
  });

  test("refuses http links, duplicate Vendors and one name on two Vendors", () => {
    expect(
      problems({
        vendors: [
          { name: "A", website: "http://a.example.org", "cve-vendors": ["Acme Inc"] },
          { name: "A" },
          { name: "B", "cve-vendors": ["acme, inc."] },
        ],
      }),
    ).toEqual([expect.stringContaining('vendors[0] "A" > website')]);
    expect(
      problems({
        vendors: [
          { name: "A", "cve-vendors": ["Acme Inc"] },
          { name: "A" },
          { name: "B", "cve-vendors": ["acme, inc."] },
        ],
      }),
    ).toEqual([
      'vendors[1] "A": duplicate Vendor name',
      'vendors[2] "B" > cve-vendors: cve-vendor "acme, inc." already belongs to Vendor "A"',
    ]);
  });

  test("refuses a CPE vendor with a colon or wildcard", () => {
    expect(problems({ vendors: [{ name: "A", "cpe-vendors": ["a:b"] }] })).toHaveLength(1);
    expect(problems({ vendors: [{ name: "A", "cpe-vendors": ["*"] }] })).toHaveLength(1);
  });
});

describe("endoflife-date Identifiers", () => {
  const catalogWith = (identifiers: object[]) => ({
    categories: [{ name: "Languages" }],
    products: [{ name: "X", categories: ["Languages"], identifiers }],
  });

  test("may sit beside keywords, as it finds no Advisories", () => {
    const catalog = parseCatalog(catalogWith([{ keywords: ["x"] }, { "endoflife-date": "x" }]));
    expect(catalog.products[0]?.identifiers).toHaveLength(2);
  });

  test("a Product has only one", () => {
    expect(() =>
      parseCatalog(catalogWith([{ "endoflife-date": "x" }, { "endoflife-date": "y" }])),
    ).toThrow("only one endoflife-date");
  });
});

describe("parseCatalog: Category feeds", () => {
  const CISA = "https://www.cisa.gov/news.xml";
  const terms = {
    "terms-url": "https://www.cisa.gov/notification",
    credit: "News from CISA.",
    store: "full",
    display: "excerpt",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    "reviewed-at": "2026-12-24",
    review: "reviewed",
  };
  const cisa = { url: CISA, publisher: "CISA", "publisher-kind": "official", terms };

  test("reads a feed with its publisher and terms, and writes it back the same", () => {
    const catalog = parseCatalog({
      categories: [
        { name: "Gov news", kind: "feed", feeds: [cisa] },
        {
          name: "Other news",
          kind: "feed",
          feeds: [
            { url: "https://news.example.org/feed", publisher: "Ex", "publisher-kind": "outlet" },
          ],
        },
      ],
    });
    expect(catalog.categories[0]?.feeds).toEqual([
      {
        url: CISA,
        publisher: "CISA",
        publisherKind: "official",
        terms: {
          termsUrl: "https://www.cisa.gov/notification",
          credit: "News from CISA.",
          store: "full",
          display: "excerpt",
          redistribute: "allowed",
          commercial: "allowed",
          logos: "not-allowed",
          reviewedAt: "2026-12-24",
          review: "reviewed",
          caveats: "",
        },
      },
    ]);
    expect(catalog.categories[1]?.feeds[0]?.terms).toBeNull();
    expect(parseCatalog(catalogToFile(catalog))).toEqual(catalog);
  });

  test("a Product feed may carry a publisher, kind, terms and a licence link", () => {
    const ogl = {
      ...terms,
      licence: "Open Government Licence v3.0",
      "licence-url": "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    };
    const catalog = parseCatalog({
      products: [
        {
          name: "P",
          feeds: [
            "https://p.example.org/a.xml",
            { url: "https://p.example.org/b.xml", publisher: "P", "publisher-kind": "vendor" },
            { url: "https://p.example.org/c.xml", terms: ogl },
          ],
        },
      ],
    });
    expect(catalog.products[0]?.feeds).toMatchObject([
      { url: "https://p.example.org/a.xml", publisher: null, publisherKind: null, terms: null },
      { url: "https://p.example.org/b.xml", publisher: "P", publisherKind: "vendor", terms: null },
      {
        publisher: null,
        terms: { licence: "Open Government Licence v3.0", licenceUrl: ogl["licence-url"] },
      },
    ]);
    expect(parseCatalog(catalogToFile(catalog))).toEqual(catalog);
    expect(
      problems({
        products: [
          {
            name: "P",
            feeds: [{ url: CISA, terms: { ...terms, commercial: "non-commercial" } }],
          },
        ],
      }),
    ).toEqual([expect.stringContaining("commercial use is non-commercial")]);
    expect(
      problems({
        products: [
          {
            name: "P",
            feeds: [CISA, { url: CISA, terms: { ...terms, commercial: "non-commercial" } }],
          },
        ],
      }),
    ).toEqual([expect.stringContaining("is listed twice, described two ways")]);
  });

  test("two Categories may share a feed described alike, but not a Product too", () => {
    expect(
      problems({
        categories: [
          { name: "A", feeds: [cisa] },
          { name: "B", feeds: [cisa] },
        ],
      }),
    ).toEqual([]);
    expect(
      problems({
        categories: [
          { name: "A", feeds: [cisa] },
          { name: "B", feeds: [{ ...cisa, publisher: "US-CERT" }] },
        ],
        products: [{ name: "P", feeds: [CISA] }],
      }),
    ).toEqual([
      `categories[1] "B" > feeds[0]: feed ${CISA} is also listed by Category "A" with another publisher or terms; one feed has one description`,
      `products[0] "P" > feeds: feed ${CISA} already belongs to Category "B"; a feed is owned by Products or Categories, never both`,
    ]);
  });

  test("refuses a feed listed twice, non-commercial terms, and bad values", () => {
    expect(
      problems({
        categories: [
          {
            name: "A",
            feeds: [cisa, { ...cisa, terms: { ...terms, commercial: "non-commercial" } }],
          },
          {
            name: "B",
            feeds: [
              {
                ...cisa,
                url: "https://news.example.org/a",
                terms: { ...terms, commercial: "permission-required" },
              },
            ],
          },
        ],
      }),
    ).toEqual([
      `categories[0] "A" > feeds[1]: feed ${CISA} is listed twice`,
      'categories[1] "B" > feeds[0] > terms: commercial use is permission-required; such feeds are left out unless their owner agrees in writing',
    ]);
    expect(
      problems({
        categories: [{ name: "A", feeds: [{ ...cisa, url: "http://www.cisa.gov/news.xml" }] }],
      }),
    ).toHaveLength(1);
    expect(
      problems({ categories: [{ name: "A", feeds: [{ ...cisa, "publisher-kind": "blog" }] }] }),
    ).toHaveLength(1);
    expect(
      problems({ categories: [{ name: "A", feeds: [{ url: CISA, publisher: "CISA" }] }] }),
    ).toHaveLength(1);
  });
});
