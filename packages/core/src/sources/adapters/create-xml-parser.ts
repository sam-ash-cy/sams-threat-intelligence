import { type X2jOptions, XMLParser } from "fast-xml-parser";

/**
 * The one XML parser set-up for untrusted files: entities are never expanded,
 * nesting is limited, and every value stays text. An adapter names only the
 * elements it keeps raw (`stopNodes`) and those that are always lists (`isArray`).
 */
export const createXmlParser = (options: Required<Pick<X2jOptions, "stopNodes" | "isArray">>) =>
  new XMLParser({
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
    ...options,
  });
