import { describe, expect, test } from "bun:test";
import {
  decodeHtmlEntities,
  htmlToPlainText,
  stripHtmlTags,
  truncateText,
} from "./html-to-plain-text.ts";

const plain = (html: string, maxLength = 1000) => htmlToPlainText(html, { maxLength });

describe("htmlToPlainText", () => {
  test("keeps the words of HTML and drops its markup", () => {
    expect(plain("<p>PHP <strong>8.6.1</strong> is out.</p><p>Update now.</p>")).toBe(
      "PHP 8.6.1 is out.\nUpdate now.",
    );
  });

  test("drops script, style and iframe content entirely", () => {
    expect(plain("a<script>alert(1)</script>b<style>p{}</style>c<iframe src=x>i</iframe>d")).toBe(
      "abcd",
    );
    expect(plain("<SCRIPT type='x'>steal()</SCRIPT>safe")).toBe("safe");
  });

  test("an unclosed script or tag drops the rest rather than keep markup", () => {
    expect(plain("ok <script>never closed")).toBe("ok");
    expect(plain("ok <img src=x onerror=alert(1)")).toBe("ok");
  });

  test("escaped HTML, as RSS descriptions send it, is unescaped and then stripped", () => {
    expect(
      plain("&lt;p&gt;Fixed &amp;amp; released&lt;/p&gt;&lt;script&gt;x()&lt;/script&gt;"),
    ).toBe("Fixed & released");
  });

  test("tags rebuilt from nested pieces are removed too", () => {
    const text = plain("<scr<script>ipt>alert(1)</script>");
    expect(text).not.toContain("<script");
    expect(text).not.toMatch(/<[a-z/!?]/i);
  });

  test("comments are dropped, and plain comparison signs kept", () => {
    expect(plain("a <!-- hidden --> b")).toBe("a b");
    expect(plain("versions 1 < 2 and 3 > 2")).toBe("versions 1 < 2 and 3 > 2");
  });

  test("control characters and broken references become spaces or U+FFFD", () => {
    expect(plain("a&#7;b&#0;c&#xD800;d\u0001e")).toBe("a b\uFFFDc\uFFFDd e");
  });

  test("singleLine joins lines, and long text is cut with an ellipsis", () => {
    expect(htmlToPlainText("<p>one</p><p>two</p>", { maxLength: 100, singleLine: true })).toBe(
      "one two",
    );
    expect(plain("abcdefghij", 5)).toBe("abcd…");
  });
});

test("decodeHtmlEntities decodes named and numeric references once, and keeps unknown ones", () => {
  expect(decodeHtmlEntities("&amp;lt; &#8211; &#x2014; &hellip; &unknown;")).toBe(
    "&lt; – — … &unknown;",
  );
});

test("stripHtmlTags ends a line at block elements only", () => {
  expect(stripHtmlTags("<a href='x'>link</a>ed<br>next")).toBe("linked\nnext");
});

test("truncateText never splits a code point", () => {
  expect(truncateText("😀😀😀", 2)).toBe("😀…");
  expect(truncateText("short", 10)).toBe("short");
});
