import { JsonStreamError } from "../wordfence/read-json-object-entries.ts";

/**
 * Reads the items of one array inside a top-level JSON object, such as the
 * `objects` of a STIX bundle (`{ "type": "bundle", "objects": [ {...}, ... ] }`),
 * from a stream of bytes, and yields each item as soon as it is complete.
 * Only one item's text is held at a time, so ATT&CK's 55 MiB bundle is read
 * in flat memory.
 *
 * It finds where each item ends by counting brackets outside strings, then
 * hands that slice to `JSON.parse`. An item that is not valid JSON on its own
 * is yielded as `malformed` and reading goes on. Only object and array items
 * are read; others are passed over. A document that is not an object, never
 * has the array, ends early, or has one item longer than `maxItemCharacters`
 * throws `JsonStreamError`.
 */

export type JsonArrayItem =
  { readonly malformed: false; readonly value: unknown } | { readonly malformed: true };

export interface ReadJsonArrayItemsOptions {
  /** The top-level key whose array is read, e.g. `objects`. */
  readonly arrayKey: string;
  /** The longest one item may be, in characters. */
  readonly maxItemCharacters: number;
}

const MAX_KEY_CHARACTERS = 200;

export async function* readJsonArrayItems(
  chunks: AsyncIterable<Uint8Array>,
  options: ReadJsonArrayItemsOptions,
): AsyncGenerator<JsonArrayItem, void, void> {
  const decoder = new TextDecoder("utf-8");
  let depth = 0;
  let started = false;
  let inString = false;
  let escaped = false;
  // The last string completed at depth 1: the key, when a `[` follows it there.
  let depthOneString = "";
  let collecting: string | null = null;
  let inArray = false;
  let foundArray = false;
  // The text of the item being read: earlier chunks' parts, plus this chunk from `start`.
  let parts: string[] = [];
  let partsLength = 0;
  let start = -1;

  const readItemsFrom = function* (text: string): Generator<JsonArrayItem> {
    for (let i = 0; i < text.length; i += 1) {
      const c = text[i] as string;
      if (inString) {
        if (collecting !== null) {
          collecting += c;
          if (collecting.length > MAX_KEY_CHARACTERS) {
            collecting = null;
            depthOneString = "";
          }
        }
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') {
          inString = false;
          if (collecting !== null) {
            depthOneString = collecting.slice(0, -1);
            collecting = null;
          }
        }
        continue;
      }
      if (c === " " || c === "\n" || c === "\r" || c === "\t") continue;
      if (!started) {
        if (c !== "{") throw new JsonStreamError("the document is not a JSON object");
        started = true;
        depth = 1;
        continue;
      }
      if (depth === 0) throw new JsonStreamError("data after the end of the document");
      if (c === '"') {
        inString = true;
        // Keys are short; a longer string at depth 1 is not kept, so it is never the key.
        if (depth === 1) collecting = "";
        continue;
      }
      if (c === "{" || c === "[") {
        if (depth === 1 && c === "[" && depthOneString === options.arrayKey && !foundArray) {
          inArray = true;
          foundArray = true;
        } else if (inArray && depth === 2) {
          start = i;
        }
        depth += 1;
      } else if (c === "}" || c === "]") {
        depth -= 1;
        if (depth < 0) throw new JsonStreamError("unbalanced brackets");
        if (inArray && depth === 2 && start >= 0) {
          const itemText = parts.join("") + text.slice(start, i + 1);
          parts = [];
          partsLength = 0;
          start = -1;
          try {
            yield { malformed: false, value: JSON.parse(itemText) };
          } catch {
            yield { malformed: true };
          }
        } else if (inArray && depth === 1) {
          inArray = false;
        }
      }
      if (depth === 1) {
        // Only a string directly before `[` names the array.
        if (c !== '"') depthOneString = c === ":" ? depthOneString : "";
      }
    }
    if (start >= 0) {
      partsLength += text.length - start;
      if (partsLength > options.maxItemCharacters) {
        throw new JsonStreamError("an item is longer than the limit");
      }
      parts.push(text.slice(start));
      start = 0;
    }
  };

  for await (const chunk of chunks) yield* readItemsFrom(decoder.decode(chunk, { stream: true }));
  yield* readItemsFrom(decoder.decode());
  if (!started || depth !== 0) throw new JsonStreamError("the document ended early");
  if (!foundArray) throw new JsonStreamError(`the document has no "${options.arrayKey}" array`);
}
