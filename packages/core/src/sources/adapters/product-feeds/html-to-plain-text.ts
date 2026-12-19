/**
 * Reduces untrusted feed text, which may be HTML, escaped HTML or plain text,
 * to plain text before it is stored (ADR-0012, ADR-0022). The result is never
 * rendered as HTML: the website shows it escaped. This step only makes sure no
 * markup, script or style content is kept as if it were words.
 *
 * It is a small scanner rather than a chain of regular expressions, so
 * removing one tag can never join two halves into a new one.
 */

/** Elements whose content is code or metadata, not readable text. */
const SKIPPED_ELEMENTS = new Set(["script", "style", "noscript", "template", "iframe", "object"]);

/** Elements that end a line of text, so their words do not run together. */
const BLOCK_ELEMENTS = new Set([
  "br",
  "p",
  "div",
  "li",
  "ul",
  "ol",
  "tr",
  "td",
  "th",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "pre",
  "blockquote",
  "hr",
  "section",
  "article",
  "table",
]);

/** The named entities feeds actually use; unknown ones are left as written. */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  deg: "°",
  times: "×",
};

const REPLACEMENT_CHARACTER = "\uFFFD";

function decodeCodePoint(codePoint: number): string {
  const invalid =
    !Number.isFinite(codePoint) ||
    codePoint <= 0 ||
    codePoint > 0x10ffff ||
    (codePoint >= 0xd800 && codePoint <= 0xdfff);
  return invalid ? REPLACEMENT_CHARACTER : String.fromCodePoint(codePoint);
}

/** Decodes `&name;`, `&#123;` and `&#x1F;` references once. */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,8}|#[0-9]{1,10}|[a-z][a-z0-9]{1,31});/gi, (whole, ref) => {
    const name = ref as string;
    if (name.startsWith("#x") || name.startsWith("#X")) {
      return decodeCodePoint(Number.parseInt(name.slice(2), 16));
    }
    if (name.startsWith("#")) return decodeCodePoint(Number.parseInt(name.slice(1), 10));
    return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function isTagStart(char: string | undefined): boolean {
  return char !== undefined && /[a-z/!?]/i.test(char);
}

/** Removes tags, comments and the content of script-like elements, keeping text. */
export function stripHtmlTags(html: string): string {
  // ASCII-only lower case keeps every index the same as in `html`.
  const lower = html.replace(/[A-Z]/g, (c) => c.toLowerCase());
  let out = "";
  let i = 0;
  while (i < html.length) {
    const char = html[i];
    if (char !== "<" || !isTagStart(html[i + 1])) {
      out += char;
      i += 1;
      continue;
    }
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    const close = html.indexOf(">", i + 1);
    if (close === -1) break; // An unfinished tag: drop the rest rather than keep markup.
    const tag = html.slice(i + 1, close);
    const name = /^\/?\s*([a-z][a-z0-9-]*)/i.exec(tag)?.[1]?.toLowerCase() ?? "";
    i = close + 1;
    if (!tag.startsWith("/") && SKIPPED_ELEMENTS.has(name)) {
      // Skip to the matching end tag; without one, skip everything after it.
      const end = lower.indexOf(`</${name}`, i);
      if (end === -1) break;
      const endClose = html.indexOf(">", end);
      i = endClose === -1 ? html.length : endClose + 1;
      continue;
    }
    // Block elements end a line; inline ones (a, b, img...) vanish without a gap.
    if (BLOCK_ELEMENTS.has(name)) out += "\n";
  }
  return out;
}

/** Control characters other than tab and newline, which no feed text needs. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

function tidyWhitespace(text: string): string {
  return text
    .replace(CONTROL_CHARACTERS, " ")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n[ \n]*/g, "\n")
    .trim();
}

/** Cuts text to at most `maxLength` characters, on a whole code point, with an ellipsis. */
export function truncateText(text: string, maxLength: number): string {
  const codePoints = Array.from(text);
  if (codePoints.length <= maxLength) return text;
  return `${codePoints
    .slice(0, maxLength - 1)
    .join("")
    .trimEnd()}…`;
}

/**
 * Feed text to plain text. Entities are decoded first, because feeds often
 * send HTML escaped (`&lt;p&gt;`), then tags are removed, then the entities
 * written inside that HTML are decoded. Any tag those produce is removed too,
 * so the result holds no markup, only text, on a single line when `singleLine`.
 */
export function htmlToPlainText(
  input: string,
  options: { readonly maxLength: number; readonly singleLine?: boolean },
): string {
  const once = stripHtmlTags(decodeHtmlEntities(input));
  let text = stripHtmlTags(decodeHtmlEntities(once));
  text = tidyWhitespace(text);
  if (options.singleLine === true) text = text.replace(/\n+/g, " ");
  return truncateText(text, options.maxLength);
}
