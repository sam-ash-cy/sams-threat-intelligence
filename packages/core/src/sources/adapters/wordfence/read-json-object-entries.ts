/**
 * Reads one top-level JSON object, `{ "<key>": <value>, ... }`, from a stream
 * of bytes, and yields each entry as soon as its value is complete. Only one
 * entry's text is held at a time, so a feed of any size is read in flat
 * memory. This is the shape of the Wordfence production feed.
 *
 * It finds where each value ends by counting brackets outside strings, then
 * hands that slice to `JSON.parse`. So:
 *   - a value that is not valid JSON on its own (`{"a": tru}`) is yielded as
 *     `malformed`, and reading goes on with the next entry;
 *   - anything wrong with the outer object itself (not an object, a missing
 *     colon or comma, data after the end, the stream ending early, or one
 *     entry longer than `maxEntryCharacters`) throws `JsonStreamError`.
 */

export type JsonObjectEntry =
  | { readonly key: string; readonly malformed: false; readonly value: unknown }
  | { readonly key: string; readonly malformed: true };

export class JsonStreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JsonStreamError";
  }
}

export interface ReadJsonObjectEntriesOptions {
  /** The longest one key or value may be, in characters. */
  readonly maxEntryCharacters: number;
}

type State =
  | "before-object"
  | "key-or-end"
  | "key"
  | "in-key"
  | "colon"
  | "value"
  | "in-value"
  | "after-value"
  | "done";

function isJsonWhitespace(c: string): boolean {
  return c === " " || c === "\n" || c === "\r" || c === "\t";
}

export async function* readJsonObjectEntries(
  chunks: AsyncIterable<Uint8Array>,
  options: ReadJsonObjectEntriesOptions,
): AsyncGenerator<JsonObjectEntry, void, void> {
  const decoder = new TextDecoder("utf-8");
  const max = options.maxEntryCharacters;
  let state: State = "before-object";
  let first = true;

  // The text of the key or value being read: earlier chunks' parts, plus the
  // current chunk from `start`.
  let parts: string[] = [];
  let partsLength = 0;
  let start = 0;
  let key = "";
  // Inside a value: bracket depth, and string state.
  let depth = 0;
  let inString = false;
  let escaped = false;

  const keep = (text: string, end: number) => {
    if (end > start) {
      parts.push(text.slice(start, end));
      partsLength += end - start;
    }
    if (partsLength > max) {
      throw new JsonStreamError(`An entry is longer than ${max} characters`);
    }
  };
  const take = (text: string, end: number): string => {
    keep(text, end);
    const whole = parts.join("");
    parts = [];
    partsLength = 0;
    return whole;
  };
  const entryOf = (valueText: string): JsonObjectEntry => {
    try {
      return { key, malformed: false, value: JSON.parse(valueText) as unknown };
    } catch {
      return { key, malformed: true };
    }
  };

  const readEntriesFrom = function* (text: string): Generator<JsonObjectEntry, void, void> {
    start = 0;
    for (let i = 0; i < text.length; i += 1) {
      const c = text[i] as string;
      switch (state) {
        case "before-object":
          if (first && c === "\uFEFF") break;
          first = false;
          if (isJsonWhitespace(c)) break;
          if (c !== "{") throw new JsonStreamError("The feed is not a JSON object");
          state = "key-or-end";
          break;
        case "key-or-end":
        case "key":
          if (isJsonWhitespace(c)) break;
          if (c === "}" && state === "key-or-end") {
            state = "done";
            break;
          }
          if (c !== '"') throw new JsonStreamError("Expected a key in the feed object");
          state = "in-key";
          start = i;
          escaped = false;
          break;
        case "in-key":
          if (escaped) escaped = false;
          else if (c === "\\") escaped = true;
          else if (c === '"') {
            const raw = take(text, i + 1);
            try {
              key = JSON.parse(raw) as string;
            } catch {
              throw new JsonStreamError("A key in the feed object is not a valid string");
            }
            state = "colon";
          }
          break;
        case "colon":
          if (isJsonWhitespace(c)) break;
          if (c !== ":") throw new JsonStreamError("Expected ':' after a key in the feed object");
          state = "value";
          break;
        case "value":
          if (isJsonWhitespace(c)) break;
          state = "in-value";
          start = i;
          depth = 0;
          inString = false;
          escaped = false;
          i -= 1; // Read this character again as part of the value.
          break;
        case "in-value":
          if (inString) {
            if (escaped) escaped = false;
            else if (c === "\\") escaped = true;
            else if (c === '"') inString = false;
          } else if (c === '"') {
            inString = true;
          } else if (c === "{" || c === "[") {
            depth += 1;
          } else if (c === "}" || c === "]") {
            if (depth > 0) {
              depth -= 1;
              if (depth === 0) {
                yield entryOf(take(text, i + 1));
                state = "after-value";
              }
            } else if (c === "}") {
              // The outer object ends right after a value with no brackets.
              yield entryOf(take(text, i));
              state = "done";
            } else {
              throw new JsonStreamError("Unexpected ']' in the feed object");
            }
          } else if (c === "," && depth === 0) {
            yield entryOf(take(text, i));
            state = "key";
          }
          break;
        case "after-value":
          if (isJsonWhitespace(c)) break;
          if (c === ",") state = "key";
          else if (c === "}") state = "done";
          else throw new JsonStreamError("Expected ',' or '}' after an entry in the feed object");
          break;
        case "done":
          if (!isJsonWhitespace(c)) {
            throw new JsonStreamError("The feed has data after its closing '}'");
          }
          break;
      }
    }
    if (state === "in-key" || state === "in-value") keep(text, text.length);
  };

  for await (const chunk of chunks) {
    yield* readEntriesFrom(decoder.decode(chunk, { stream: true }));
  }
  yield* readEntriesFrom(decoder.decode());
  const end = state as State; // Changed inside `process`, which TypeScript cannot see.
  if (end !== "done") {
    throw new JsonStreamError(
      end === "before-object" ? "The feed is empty" : "The feed ended before its closing '}'",
    );
  }
}
