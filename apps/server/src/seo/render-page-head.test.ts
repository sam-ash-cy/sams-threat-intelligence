import { describe, expect, test } from "bun:test";
import { PRIVACY_EMAIL } from "@sti/core";
import {
  jsonForScript,
  renderPageHead,
  shortDescription,
  withPageHead,
} from "./render-page-head.ts";

describe("render-page-head", () => {
  test("shortDescription keeps short text, cuts long text at a word", () => {
    expect(shortDescription("  One\n line.  ")).toBe("One line.");
    const cut = shortDescription(`${"word ".repeat(50)}end`);
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut).toMatch(/word…$/);
  });

  test("jsonForScript escapes what could close a script tag", () => {
    expect(jsonForScript({ a: "</script>&" })).toBe('{"a":"\\u003c/script\\u003e\\u0026"}');
  });

  test("withPageHead replaces the title, or adds before </head>; `$` stays literal", () => {
    expect(withPageHead("<head><title>Old</title></head>", "<title>$& $1</title>")).toBe(
      "<head><title>$& $1</title></head>",
    );
    expect(withPageHead("<head></head>", "<title>New</title>")).toContain(
      "<title>New</title>\n  </head>",
    );
  });

  test("every head gives the website the privacy contact, escaped, or the default", () => {
    const head = { title: "Privacy", description: "d", path: "/privacy", noindex: false };
    const site = { siteUrl: "https://example.org", indexing: true };
    expect(renderPageHead(head, { ...site, privacyEmail: 'a"b@example.org' })).toContain(
      '<meta name="privacy-contact" content="a&quot;b@example.org" />',
    );
    expect(renderPageHead(head, site)).toContain(
      `<meta name="privacy-contact" content="${PRIVACY_EMAIL}" />`,
    );
  });
});
