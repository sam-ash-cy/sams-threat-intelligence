import { DEFAULT_SITE_NAME, fullPageTitle, PRIVACY_EMAIL } from "@sti/core";
/** What one page's server-rendered `<head>` says. */
export interface PageHead {
  /** The page's own title; the site name is added unless `fullTitle` is set. */
  title: string;
  fullTitle?: boolean;
  description: string;
  /** The canonical path, without query or trailing slash. */
  path: string;
  /** Never indexed, whatever the launch switch says. */
  noindex: boolean;
  /** The page does not exist: the website is served with HTTP 404. */
  notFound?: boolean;
  ogType?: "website" | "article";
  /** The page's Atom feed, for feed readers: `<link rel="alternate">`. */
  feed?: { title: string; path: string };
  jsonLd?: Record<string, unknown>;
}

/** The launch switch and the public address canonical URLs start with. */
export interface SearchEngineSettings {
  /** The public origin, without a trailing slash, such as `https://example.org`. */
  siteUrl: string;
  /** Off until the public launch: then every page is `noindex` and robots.txt disallows all. */
  indexing: boolean;
  /** The privacy contact (PRIVACY_CONTACT_EMAIL), given to the website in a meta tag. */
  privacyEmail?: string;
}

const DESCRIPTION_MAX = 160;

/** Escapes text for an HTML text node or a quoted attribute. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** JSON for a `<script>`: `<`, `>` and `&` escaped so no text can close the tag. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
}

/** One line of at most 160 characters, cut at a word with "…", for a description tag. */
export function shortDescription(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= DESCRIPTION_MAX) return line;
  const cut = line.slice(0, DESCRIPTION_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[\s.,;:]+$/, "")}…`;
}

/** The `<title>` and every tag after it, each value escaped. */
export function renderPageHead(
  head: PageHead,
  settings: SearchEngineSettings,
  siteName: string = DEFAULT_SITE_NAME,
): string {
  const title = head.fullTitle === true ? head.title : fullPageTitle(head.title, siteName);
  const description = shortDescription(head.description);
  const url = `${settings.siteUrl}${head.path}`;
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
    `<meta property="og:type" content="${head.ogType ?? "website"}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    // shortcut: one plain image for every page; per-page images if sharing matters.
    `<meta property="og:image" content="${escapeHtml(settings.siteUrl)}/og-image.png" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="privacy-contact" content="${escapeHtml(settings.privacyEmail ?? PRIVACY_EMAIL)}" />`,
  ];
  if (head.feed !== undefined) {
    tags.push(
      `<link rel="alternate" type="application/atom+xml" title="${escapeHtml(head.feed.title)}" href="${escapeHtml(`${settings.siteUrl}${head.feed.path}`)}" />`,
    );
  }
  if (head.noindex || !settings.indexing) {
    tags.push(`<meta name="robots" content="noindex" />`);
  }
  if (head.jsonLd !== undefined) {
    const ld = { "@context": "https://schema.org", ...head.jsonLd, url };
    tags.push(`<script type="application/ld+json">${jsonForScript(ld)}</script>`);
  }
  return tags.join("\n    ");
}

/** Puts the head in place of index.html's `<title>`, or before `</head>` when it has none. */
export function withPageHead(indexHtml: string, head: string): string {
  // Replacer functions, so a `$` in the head is never read as a pattern.
  return /<title>[^<]*<\/title>/.test(indexHtml)
    ? indexHtml.replace(/<title>[^<]*<\/title>/, () => head)
    : indexHtml.replace("</head>", () => `${head}\n  </head>`);
}
