import { expect, test } from "bun:test";
import { wordpressSlugsFromReferences } from "./wordpress-slugs-from-references.ts";

test.each<[string, string[], string[]]>([
  [
    "https://plugins.trac.wordpress.org/browser/elementor/tags/3.20.0/includes/x.php",
    ["elementor"],
    [],
  ],
  ["https://plugins.trac.wordpress.org/browser/elementor/", ["elementor"], []],
  ["https://wordpress.org/plugins/elementor/", ["elementor"], []],
  ["https://www.wordpress.org/plugins/Elementor", ["elementor"], []],
  ["https://wordpress.org/themes/astra/", [], ["astra"]],
  ["https://themes.trac.wordpress.org/browser/astra/4.0/x.php", [], ["astra"]],
  ["https://wordpress.org/plugins/royal-elementor-addons/", ["royal-elementor-addons"], []],
  // Not slugs:
  ["https://wordpress.org/plugins/browse/popular/", [], []],
  ["https://wordpress.org/plugins/", [], []],
  ["https://plugins.trac.wordpress.org/changeset/3000000", [], []],
  ["https://wordpress.org.evil.example/plugins/elementor/", [], []],
  ["https://evil.example/wordpress.org/plugins/elementor/", [], []],
  ["https://evil.example/?u=https://wordpress.org/plugins/elementor/", [], []],
  ["ftp://wordpress.org/plugins/elementor/", [], []],
  ["javascript:alert(1)//wordpress.org/plugins/elementor/", [], []],
  ["https://wordpress.org/plugins/%3Cscript%3E/", [], []],
  ["not a url", [], []],
])("%s", (reference, plugins, themes) => {
  expect(wordpressSlugsFromReferences([reference])).toEqual({ plugins, themes });
});

test("each slug once, sorted", () => {
  expect(
    wordpressSlugsFromReferences([
      "https://wordpress.org/plugins/b/",
      "https://plugins.trac.wordpress.org/browser/a/x",
      "https://wordpress.org/plugins/a/",
    ]),
  ).toEqual({ plugins: ["a", "b"], themes: [] });
});
