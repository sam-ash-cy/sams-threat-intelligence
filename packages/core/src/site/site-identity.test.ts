import { expect, test } from "bun:test";
import * as fc from "fast-check";
import { checkLogo, siteNameSchema } from "./site-identity.ts";

const text = (s: string) => new TextEncoder().encode(s);

test("a site name is trimmed text of 1 to 60 characters", () => {
  expect(siteNameSchema.parse("  Acme Intel ")).toBe("Acme Intel");
  expect(siteNameSchema.safeParse("   ").success).toBe(false);
  expect(siteNameSchema.safeParse("x".repeat(61)).success).toBe(false);
  expect(siteNameSchema.parse("x".repeat(60))).toHaveLength(60);
});

test("a logo's type comes from its bytes: PNG, WebP or SVG only", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  expect(checkLogo(png)).toEqual({ ok: true, type: "image/png" });
  expect(checkLogo(text("RIFF\0\0\0\0WEBPVP8 "))).toEqual({ ok: true, type: "image/webp" });
  const svg =
    '<?xml version="1.0"?>\n<!-- logo --><svg xmlns="http://www.w3.org/2000/svg"><use href="#a"/></svg>';
  expect(checkLogo(text(svg))).toEqual({ ok: true, type: "image/svg+xml" });
  expect(checkLogo(text("GIF89a")).ok).toBe(false);
  expect(checkLogo(text("<html><svg></svg></html>")).ok).toBe(false);
  expect(checkLogo(new Uint8Array(0)).ok).toBe(false);
  expect(checkLogo(new Uint8Array(256 * 1024 + 1)).ok).toBe(false);
});

test("an SVG that can run code or load another file is refused", () => {
  for (const svg of [
    "<svg><script>alert(1)</script></svg>",
    "<svg><foreignObject><p>x</p></foreignObject></svg>",
    '<svg xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>',
    '<svg xmlns:s="http://www.w3.org/2000/svg"><s:foreignObject/></svg>',
    '<svg onload="alert(1)"/>',
    '<svg><a href="javascript:alert(1)"><circle/></a></svg>',
    '<svg><image href="https://evil.example/x.png"/></svg>',
    '<svg><use xlink:href="other.svg#a"/></svg>',
    '<svg><rect style="fill:url(https://evil.example/f)"/></svg>',
    "<svg><style>@import 'https://evil.example/a.css';</style></svg>",
    '<!DOCTYPE svg [<!ENTITY x "y">]><svg>&x;</svg>',
  ]) {
    expect(checkLogo(text(svg))).toMatchObject({ ok: false });
  }
});

// Property tests: a logo upload is untrusted bytes.
test("checkLogo never throws on arbitrary bytes", () => {
  fc.assert(
    fc.property(fc.uint8Array({ maxLength: 2048 }), (bytes) => {
      const result = checkLogo(bytes);
      expect(typeof result.ok).toBe("boolean");
    }),
  );
});

test("an SVG with a script anywhere in it is always refused", () => {
  const svgText = fc.string({ maxLength: 200 }).filter((s) => !s.includes("<"));
  fc.assert(
    fc.property(svgText, svgText, fc.constantFrom("<script>", "<s:script>"), (a, b, script) => {
      expect(checkLogo(text(`<svg>${a}${script}${b}</svg>`)).ok).toBe(false);
    }),
  );
});
