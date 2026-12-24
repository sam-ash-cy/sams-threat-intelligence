import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import type { Source } from "../../source.ts";
import { describeUrlForErrors, SourceFetchError } from "../../source-fetch-error.ts";
import { readZipEntries } from "../cve-list/read-zip-entries.ts";
import {
  decodeHtmlEntities,
  stripHtmlTags,
  truncateText,
} from "../product-feeds/html-to-plain-text.ts";

/**
 * The CWE and CAPEC catalogues (ADR-0044): MITRE's names and short
 * descriptions of every weakness and attack pattern, so a page can say what
 * CWE-89 is and a filter can reach CWEs through a CAPEC (ADR-0041). Reference
 * data, not Source Records: the runner stores the drafts in `cwe_entries` and
 * `capec_entries` (`stores`). Checked weekly. The runner keeps one ETag per
 * Source, so only the CWE zip is asked for conditionally (an unchanged one
 * costs a 304); the CAPEC file, under 4 MiB, is read whole each time.
 *
 *   GET https://cwe.mitre.org/data/xml/cwec_latest.xml.zip   (one XML file inside)
 *   GET https://capec.mitre.org/data/xml/capec_latest.xml
 *
 * The XML is parsed with entities off and size-capped (ADR-0027). An entry
 * that does not parse is left out and recorded; a file with none fails the Sync.
 */

export const CWE_CAPEC_SOURCE_ID = "cwe-capec";
export const CWE_HOST = "cwe.mitre.org";
export const CAPEC_HOST = "capec.mitre.org";
export const CWE_ZIP_URL = `https://${CWE_HOST}/data/xml/cwec_latest.xml.zip`;
export const CAPEC_XML_URL = `https://${CAPEC_HOST}/data/xml/capec_latest.xml`;

/** The CWE file is about 19 MiB inflated in 2026; a zip bomb stops here (ADR-0022). */
const CWE_ZIP_LIMITS = {
  maxEntries: 4,
  maxEntryBytes: 64 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024,
};
const MAX_NAME_CHARACTERS = 300;
const MAX_DESCRIPTION_CHARACTERS = 2000;

/** One CWE or CAPEC entry, as the draft carries it to its table. */
export const weaknessCatalogEntrySchema = z.object({
  /** `CWE-79` or `CAPEC-66`. */
  id: z.string().regex(/^(CWE|CAPEC)-[0-9]{1,7}$/),
  name: z.string().min(1).max(MAX_NAME_CHARACTERS),
  /** Plain text; empty when MITRE gives none. */
  description: z.string().max(MAX_DESCRIPTION_CHARACTERS),
  /** A CAPEC's related CWEs, sorted; always empty for a CWE. */
  cweIds: z.array(z.string().regex(/^CWE-[0-9]{1,7}$/)).max(500),
});
export type WeaknessCatalogEntry = z.output<typeof weaknessCatalogEntrySchema>;

// Descriptions are kept raw (`stopNodes`) and reduced to plain text by us.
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
  stopNodes: ["*.Description", "*.Summary"],
  isArray: (name) =>
    ["Weakness", "Category", "Grouping", "Attack_Pattern", "Related_Weakness"].includes(name),
});

type XmlNode = Record<string, unknown>;
const nodes = (value: unknown): XmlNode[] => (Array.isArray(value) ? (value as XmlNode[]) : []);
/**
 * XML text to plain text: real (xhtml) tags are removed first, then entities
 * decoded once, so a description that writes `&lt;script&gt;` keeps it as
 * words. Pages show it escaped (ADR-0022).
 */
function plain(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  const text = decodeHtmlEntities(stripHtmlTags(value))
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it removes.
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return truncateText(text, maxLength);
}

/** An entry that did not check out, by an ID safe to record. */
export interface BadCatalogEntry {
  readonly bad: string;
}

/** One XML element as an entry, or its ID when it does not check out. */
function entryOf(prefix: "CWE" | "CAPEC", node: XmlNode): WeaknessCatalogEntry | BadCatalogEntry {
  const id = String(node["@_ID"]);
  // A CWE's own Related_Weaknesses are its parents and peers, not links to keep.
  const related =
    prefix === "CAPEC"
      ? nodes((node["Related_Weaknesses"] as XmlNode | undefined)?.["Related_Weakness"])
      : [];
  const cweIds = [...new Set(related.map((r) => `CWE-${String(r["@_CWE_ID"])}`))].sort();
  const parsed = weaknessCatalogEntrySchema.safeParse({
    id: `${prefix}-${id}`,
    name: plain(node["@_Name"], MAX_NAME_CHARACTERS),
    description: plain(node["Description"] ?? node["Summary"], MAX_DESCRIPTION_CHARACTERS),
    cweIds,
  });
  if (parsed.success) return parsed.data;
  return { bad: `${prefix}-${/^[0-9]{1,7}$/.test(id) ? id : "unknown"}` };
}

/** The weaknesses, categories and groupings of a CWE catalogue document. */
export function readCweCatalogXml(xml: string): (WeaknessCatalogEntry | BadCatalogEntry)[] {
  const root = parser.parse(xml)?.Weakness_Catalog as XmlNode | undefined;
  if (root === undefined) return [];
  const section = (name: string, item: string) =>
    nodes((root[name] as XmlNode | undefined)?.[item]);
  return [
    ...section("Weaknesses", "Weakness"),
    ...section("Categories", "Category"),
    ...section("Groupings", "Grouping"),
  ].map((node) => entryOf("CWE", node));
}

/** The attack patterns of a CAPEC catalogue document. */
export function readCapecCatalogXml(xml: string): (WeaknessCatalogEntry | BadCatalogEntry)[] {
  const root = parser.parse(xml)?.Attack_Pattern_Catalog as XmlNode | undefined;
  return nodes((root?.["Attack_Patterns"] as XmlNode | undefined)?.["Attack_Pattern"]).map((node) =>
    entryOf("CAPEC", node),
  );
}

export const cweCapecSource: Source = {
  id: CWE_CAPEC_SOURCE_ID,
  route: "aggregator",
  key: "none",
  // Two requests a Sync; this only guards against a runaway.
  rateLimit: { requests: 2, perSeconds: 10 },
  allowedHosts: [CWE_HOST, CAPEC_HOST],
  timeoutMs: 2 * 60_000,
  // ADR-0044 asks for monthly; the runner's longest interval is a week, and a 304 costs nothing.
  syncIntervalMinutes: 7 * 24 * 60,
  stores: "weakness-catalog",
  attribution: {
    name: "MITRE CWE and CAPEC",
    homepage: "https://cwe.mitre.org/",
    termsUrl: "https://cwe.mitre.org/about/termsofuse.html",
    notice:
      "CWE and CAPEC are copyright The MITRE Corporation, used under their terms of use (https://cwe.mitre.org/about/termsofuse.html, https://capec.mitre.org/about/termsofuse.html). CWE and CAPEC are trademarks of The MITRE Corporation.",
  },
  terms: {
    credit: "Weakness and attack pattern names from MITRE's CWE and CAPEC.",
    store: "full",
    display: "full",
    redistribute: "allowed",
    commercial: "allowed",
    logos: "not-allowed",
    reviewedAt: "2026-12-23",
    review: "reviewed",
    caveats:
      "MITRE grants a royalty-free licence for research, development and commercial use, on condition that its copyright designation and licence are reproduced with any copy.",
  },
  async *sync({ request, recordSkip }) {
    const files = [
      { url: CWE_ZIP_URL, read: readCweCatalogXml, zipped: true },
      { url: CAPEC_XML_URL, read: readCapecCatalogXml, zipped: false },
    ];
    for (const file of files) {
      const response = await request.fetch(file.url, { conditional: file.zipped });
      if (response.notModified) continue;
      const invalid = () =>
        new SourceFetchError(
          "invalid-response",
          `Response from ${describeUrlForErrors(response.url)} is not a MITRE catalogue`,
        );
      let entries: (WeaknessCatalogEntry | BadCatalogEntry)[];
      try {
        const xml = file.zipped ? await onlyXmlInZip(response.bytes?.()) : response.text();
        entries = xml === undefined ? [] : file.read(xml);
      } catch {
        // A broken zip, text that is not UTF-8 or XML the parser refuses.
        throw invalid();
      }
      let good = 0;
      for (const entry of entries) {
        if ("bad" in entry) {
          recordSkip?.({ kind: "skipped-record", key: entry.bad, reason: "unreadable" });
          continue;
        }
        good += 1;
        yield {
          sourceId: CWE_CAPEC_SOURCE_ID,
          externalId: entry.id,
          payload: entry,
          modifiedAt: null,
        };
      }
      if (good === 0) throw invalid();
    }
    return undefined;
  },
};

/** The text of the one `.xml` file in the CWE zip. */
async function onlyXmlInZip(zip: Uint8Array | undefined): Promise<string | undefined> {
  if (zip === undefined) return undefined;
  for await (const entry of readZipEntries(zip, CWE_ZIP_LIMITS)) {
    if (entry.name.endsWith(".xml") && entry.bytes !== null) {
      return new TextDecoder("utf-8", { fatal: true }).decode(entry.bytes);
    }
  }
  return undefined;
}
