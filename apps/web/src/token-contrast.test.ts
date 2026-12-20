import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// Reads the real stylesheet, so a palette edit that breaks contrast fails here (ADR-0056).
const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

function tokensIn(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [
      m[1] as string,
      m[2] as string,
    ]),
  );
}
function blockAfter(marker: string): string {
  const open = css.indexOf("{", css.indexOf(marker));
  return css.slice(open + 1, css.indexOf("}", open));
}

const light = tokensIn(blockAfter(":root {"));
// A dark theme only overrides some tokens; the rest (severity colours) are shared.
const dark = { ...light, ...tokensIn(blockAfter(':root[data-theme="dark"]')) };
const osDark = { ...light, ...tokensIn(blockAfter(":root:not([data-theme")) };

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
  ["text-secondary", "page", TEXT, "secondary text on the page"],
  ["text-secondary", "surface", TEXT, "secondary text on cards"],
  ["surface", "text", TEXT, "text on pressed and Exploited fills"],
  // Known gap: light-theme link text in the accent is 4.1:1 on cards and 3.9:1 on the page,
  // under the 4.5:1 text minimum. Fixing it means a darker accent (a new ADR); this is a floor.
  ["accent", "page", 3.9, "accent link text on the page (known gap, floor only)"],
  ["accent", "surface", NON_TEXT, "focus ring on cards"],
  ["accent", "page", NON_TEXT, "focus ring on the page"],
  // Known gap: WCAG 1.4.11 wants 3:1 for control borders. ADR-0016's greys give about 1.8:1;
  // raising it changes the palette and needs its own ADR. This floor stops it getting worse.
  ["border", "surface", 1.7, "control borders (known gap, floor only)"],
  ["critical", "surface", NON_TEXT, "Critical shape"],
];

describe("theme tokens", () => {
  for (const [name, theme] of [
    ["light", light],
    ["dark", dark],
    ["OS dark", osDark],
  ] as const) {
    test(`${name}: every colour role is defined`, () => {
      for (const role of [
        "page",
        "surface",
        "hairline",
        "border",
        "text",
        "text-secondary",
        "accent",
      ])
        expect(theme[role]).toBeDefined();
    });
    for (const [fg, bg, min, what] of PAIRS) {
      test(`${name}: ${what} is at least ${min}:1`, () => {
        expect(contrast(theme[fg] as string, theme[bg] as string)).toBeGreaterThanOrEqual(min);
      });
    }
  }

  test("the dark blocks agree", () => {
    expect(osDark).toEqual({ ...light, ...dark });
  });

  // Severity colours are decoration beside the label (ADR-0016), so they only need
  // to be visible; the word carries the meaning and is checked as text above.
  test("severity shapes are visible against the surface in both themes", () => {
    for (const theme of [light, dark])
      for (const colour of ["critical", "high", "medium"])
        expect(
          contrast(theme[colour] as string, theme["surface"] as string),
        ).toBeGreaterThanOrEqual(1.5);
  });
});
