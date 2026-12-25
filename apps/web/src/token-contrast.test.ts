import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Reads the real stylesheet, so a palette edit that breaks contrast fails here.
const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

function tokensIn(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [
      m[1] as string,
      m[2] as string,
    ]),
  );
}
const open = css.indexOf("{", css.indexOf(":root {"));
const tokens = tokensIn(css.slice(open + 1, css.indexOf("}", open)));

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground, background, minimum ratio, what it is]
const TEXT = 4.5;
const NON_TEXT = 3;
const PAIRS: [string, string, number, string][] = [
  ["text", "page", TEXT, "body text on the page"],
  ["text", "surface", TEXT, "body text on cards"],
  ["text", "surface-sunken", TEXT, "text in table heads"],
  ["text-secondary", "page", TEXT, "secondary text on the page"],
  ["text-secondary", "surface", TEXT, "secondary text on cards"],
  ["text-secondary", "surface-sunken", TEXT, "table head labels"],
  ["text-secondary", "unscored", TEXT, "the unscored square"],
  ["surface", "text", TEXT, "text on pressed fills"],
  ["accent", "page", TEXT, "links on the page"],
  ["accent", "surface", TEXT, "links on cards"],
  ["accent-hover", "surface", TEXT, "hovered links"],
  ["surface", "accent", TEXT, "primary button text"],
  ["accent", "navy", NON_TEXT, "focus ring on navy"],
  ["accent", "surface", NON_TEXT, "focus ring on cards"],
  // WCAG 1.4.11: control borders need 3:1.
  ["border", "surface", NON_TEXT, "control borders on cards"],
  ["border", "page", NON_TEXT, "control borders on the page"],
  // Severity squares hold the score in white.
  ["surface", "critical", TEXT, "score on a Critical square"],
  ["surface", "high", TEXT, "score on a High square"],
  ["surface", "medium", TEXT, "score on a Medium square"],
  ["surface", "low", TEXT, "score on a Low square"],
  ["surface", "exploited", TEXT, "the Exploited tag and red button"],
  ["surface", "fixed", TEXT, "the green button"],
  ["fixed", "surface", TEXT, "the Fixed tag"],
  ["warning", "surface", TEXT, "warning text"],
  ["on-navy", "navy", TEXT, "header and hero text"],
  ["on-navy-secondary", "navy", TEXT, "hero description"],
  ["on-navy-secondary", "navy-control", TEXT, "header search box"],
  ["on-navy-secondary", "navy-raised", TEXT, "hero stat labels"],
  ["on-navy-critical", "navy-raised", TEXT, "red hero stat"],
  ["on-navy-warning", "navy-raised", TEXT, "amber hero stat"],
  ["on-navy-fixed", "navy-raised", TEXT, "green hero stat"],
];

describe("colour tokens", () => {
  for (const [fg, bg, min, what] of PAIRS) {
    test(`${what} is at least ${min}:1`, () => {
      expect(tokens[fg]).toBeDefined();
      expect(tokens[bg]).toBeDefined();
      expect(contrast(tokens[fg] as string, tokens[bg] as string)).toBeGreaterThanOrEqual(min);
    });
  }

  test("no dark theme, no gradients", () => {
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).not.toContain("data-theme");
    expect(css).not.toContain("gradient");
  });
});
