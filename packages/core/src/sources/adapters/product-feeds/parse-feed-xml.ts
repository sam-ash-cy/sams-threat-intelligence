import { XMLParser } from "fast-xml-parser";
import { decodeHtmlEntities, htmlToPlainText } from "./html-to-plain-text.ts";

/**
 * Reads an RSS 2.0, RSS 1.0 (RDF) or Atom feed into plain-text items
 * (ADR-0012). Feed XML is untrusted (ADR-0022), so:
 *
 *   - a document with a DOCTYPE is refused outright. Feeds do not need one,
 *     and refusing it rules out external entities (XXE) and entity expansion
 *     ("billion laughs") whatever the parser would do with them;
 *   - the parser runs with entity processing off; character references are
 *     decoded by our own code, once, and never expanded into markup;
 *   - the document, the item count and every text field have size limits;
 *   - titles and summaries are reduced to plain text, and links are kept
 *     only when they are http(s), resolved against the feed's own URL.
 */

export const MAX_FEED_XML_CHARACTERS = 5 * 1024 * 1024;
/** Items kept from one feed. Feeds list newest first, so these are the newest. */
export const MAX_FEED_ITEMS = 200;
export const MAX_BULLETIN_TITLE_LENGTH = 300;
export const MAX_BULLETIN_SUMMARY_LENGTH = 2000;
/** Longer guids and links are replaced by a hash, to fit the external ID limit. */
const MAX_ITEM_ID_LENGTH = 400;

export interface FeedItem {
  /** The item's guid or Atom id, else its link, else a hash of its title and date. */
  readonly externalId: string;
  readonly title: string;
  /** An http(s) link, or "" when the item had none we could trust. */
  readonly url: string;
  readonly summary: string;
  readonly publishedAt: Date | null;
}

/** The feed could not be read. The message is ours, never quoted from the feed. */
export class FeedParseError extends Error {
  constructor(problem: string, options?: { cause?: unknown }) {
    super(problem, options);
    this.name = "FeedParseError";
  }
}

/** Elements whose content is HTML, or may be: they are kept as raw text and stripped by us. */
const TEXT_ELEMENTS = ["title", "summary", "content", "description", "content:encoded"];

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  processEntities: false,
  htmlEntities: false,
  parseTagValue: false,
  parseAttributeValue: false,
  ignoreDeclaration: true,
  ignorePiTags: true,
  trimValues: true,
  maxNestedTags: 64,
  stopNodes: TEXT_ELEMENTS.map((name) => `..${name}`),
  isArray: (name) => name === "item" || name === "entry" || name === "link",
});

type XmlNode = Record<string, unknown>;

function asNode(value: unknown): XmlNode | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as XmlNode)
    : undefined;
}

function asNodes(value: unknown): XmlNode[] {
  if (Array.isArray(value)) return value.map(asNode).filter((n) => n !== undefined);
  const node = asNode(value);
  return node === undefined ? [] : [node];
}

/** The text of an element, whether the parser gave a string or an object with "#text". */
function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const node = asNode(value);
  if (node !== undefined) return textOf(node["#text"]);
  if (Array.isArray(value)) return textOf(value[0]);
  return "";
}

/** Replaces each `<![CDATA[...]]>` with its content, scanning rather than matching. */
function unwrapCdata(raw: string): string {
  let out = "";
  let from = 0;
  for (;;) {
    const start = raw.indexOf("<![CDATA[", from);
    if (start === -1) return out + raw.slice(from);
    const end = raw.indexOf("]]>", start + 9);
    out += raw.slice(from, start);
    if (end === -1) return out + raw.slice(start + 9);
    out += raw.slice(start + 9, end);
    from = end + 3;
  }
}

function plainText(value: unknown, maxLength: number, singleLine: boolean): string {
  return htmlToPlainText(unwrapCdata(textOf(value)), { maxLength, singleLine });
}

/** A link from the feed, made absolute, kept only if it is http(s). */
function safeLink(raw: string, feedUrl: string): string {
  const trimmed = decodeHtmlEntities(raw.trim());
  if (trimmed === "") return "";
  try {
    const url = new URL(trimmed, feedUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username !== "" || url.password !== "") return "";
    return url.href;
  } catch {
    return "";
  }
}

function parseDate(raw: string): Date | null {
  const text = raw.trim();
  if (text === "") return null;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  // Years past 9999 have no ISO 8601 form the payload schema accepts.
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? date : null;
}

/** FNV-1a, 64 bits as hex: a stable short ID, not a security measure. */
export function stableHash(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, "0");
}

function itemId(candidates: readonly string[], title: string, published: Date | null): string {
  const id = candidates.map((c) => decodeHtmlEntities(c.trim())).find((c) => c !== "");
  if (id !== undefined) return id.length <= MAX_ITEM_ID_LENGTH ? id : `hash:${stableHash(id)}`;
  return `hash:${stableHash(`${title}\u0000${published?.toISOString() ?? ""}`)}`;
}

function rssItem(item: XmlNode, feedUrl: string): FeedItem {
  const title = plainText(item["title"], MAX_BULLETIN_TITLE_LENGTH, true);
  const linkText = textOf(asNodes(item["link"])[0] ?? item["link"]);
  const url = safeLink(linkText, feedUrl);
  const publishedAt = parseDate(textOf(item["pubDate"] ?? item["dc:date"]));
  const summary = plainText(
    item["description"] ?? item["content:encoded"],
    MAX_BULLETIN_SUMMARY_LENGTH,
    false,
  );
  const guid = textOf(item["guid"]);
  return {
    externalId: itemId([guid, textOf(item["@_rdf:about"]), linkText], title, publishedAt),
    title,
    url,
    summary,
    publishedAt,
  };
}

/** Atom: the alternate link (or a link with no rel), else the content's src, else an http(s) id. */
function atomLink(entry: XmlNode, feedUrl: string): string {
  const links = asNodes(entry["link"]);
  const alternate =
    links.find((l) => l["@_rel"] === "alternate") ?? links.find((l) => l["@_rel"] === undefined);
  const candidates = [
    textOf(alternate?.["@_href"]),
    textOf(asNode(entry["content"])?.["@_src"]),
    textOf(entry["id"]),
  ];
  for (const candidate of candidates) {
    const link = safeLink(candidate, feedUrl);
    if (link !== "") return link;
  }
  return "";
}

function atomEntry(entry: XmlNode, feedUrl: string): FeedItem {
  const title = plainText(entry["title"], MAX_BULLETIN_TITLE_LENGTH, true);
  const publishedAt = parseDate(textOf(entry["published"] ?? entry["updated"]));
  const content = asNode(entry["content"]);
  // Content given only by reference (`src`) has no text of its own.
  const summarySource =
    entry["summary"] ?? (content?.["@_src"] === undefined ? entry["content"] : undefined);
  const url = atomLink(entry, feedUrl);
  return {
    externalId: itemId([textOf(entry["id"]), url], title, publishedAt),
    title,
    url,
    summary: plainText(summarySource, MAX_BULLETIN_SUMMARY_LENGTH, false),
    publishedAt,
  };
}

/**
 * True when the markup itself, outside CDATA sections and comments, holds a
 * DOCTYPE or an entity declaration. A post quoting `<!DOCTYPE html>` inside
 * CDATA is only text, so it does not count.
 */
export function declaresDoctypeOrEntities(xml: string): boolean {
  const markup = /<!(?:doctype|entity)/i;
  let from = 0;
  for (;;) {
    const cdata = xml.indexOf("<![CDATA[", from);
    const comment = xml.indexOf("<!--", from);
    const starts = [cdata, comment].filter((i) => i !== -1);
    const next = starts.length === 0 ? -1 : Math.min(...starts);
    if (markup.test(xml.slice(from, next === -1 ? xml.length : next))) return true;
    if (next === -1) return false;
    const end = next === cdata ? xml.indexOf("]]>", next + 9) : xml.indexOf("-->", next + 4);
    if (end === -1) return false; // Unterminated: the parser refuses it as malformed.
    from = end + 3;
  }
}

/** Parses feed XML into at most `MAX_FEED_ITEMS` items, newest first as the feed lists them. */
export function parseFeedXml(xml: string, feedUrl: string): FeedItem[] {
  if (xml.length > MAX_FEED_XML_CHARACTERS) {
    throw new FeedParseError(`is larger than ${MAX_FEED_XML_CHARACTERS} characters`);
  }
  if (declaresDoctypeOrEntities(xml)) {
    throw new FeedParseError("declares a DOCTYPE or entities, which feeds never need");
  }
  let document: XmlNode;
  try {
    document = asNode(parser.parse(xml, true)) ?? {};
  } catch (cause) {
    throw new FeedParseError("is not well-formed XML", { cause });
  }

  const rss = asNode(document["rss"]);
  const rdf = asNode(document["rdf:RDF"]);
  const atom = asNode(document["feed"]);
  let items: FeedItem[];
  if (rss !== undefined) {
    const channel = asNode(rss["channel"]);
    if (channel === undefined) throw new FeedParseError("is RSS without a channel");
    items = asNodes(channel["item"])
      .slice(0, MAX_FEED_ITEMS)
      .map((item) => rssItem(item, feedUrl));
  } else if (rdf !== undefined) {
    items = asNodes(rdf["item"])
      .slice(0, MAX_FEED_ITEMS)
      .map((item) => rssItem(item, feedUrl));
  } else if (atom !== undefined) {
    items = asNodes(atom["entry"])
      .slice(0, MAX_FEED_ITEMS)
      .map((entry) => atomEntry(entry, feedUrl));
  } else {
    throw new FeedParseError("is neither RSS nor Atom");
  }
  return items;
}
