import { describe, expect, test } from "bun:test";
import {
  type JsonObjectEntry,
  JsonStreamError,
  readJsonObjectEntries,
} from "./read-json-object-entries.ts";

const encoder = new TextEncoder();

async function* chunksOf(...parts: (string | Uint8Array)[]): AsyncGenerator<Uint8Array> {
  for (const part of parts) yield typeof part === "string" ? encoder.encode(part) : part;
}

async function readAll(
  chunks: AsyncIterable<Uint8Array>,
  maxEntryCharacters = 1_000_000,
): Promise<JsonObjectEntry[]> {
  const out: JsonObjectEntry[] = [];
  for await (const entry of readJsonObjectEntries(chunks, { maxEntryCharacters })) out.push(entry);
  return out;
}

async function errorOf(promise: Promise<unknown>): Promise<JsonStreamError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof JsonStreamError) return error;
    throw error;
  }
  throw new Error("expected the read to fail");
}

// Strings hold the characters that end values elsewhere, and a multi-byte character.
const FEED = JSON.stringify(
  {
    "id-1": { id: "id-1", title: 'Braces } ] , and "quotes" \\ in a string', n: [1, { x: null }] },
    'id "2"': { id: "id-2", title: "Café, naïve — 漢字 😀" },
    "id-3": 42,
    "id-4": "plain",
    "id-5": [true, false],
  },
  null,
  2,
);
const EXPECTED = Object.entries(JSON.parse(FEED) as Record<string, unknown>).map(
  ([key, value]) => ({ key, malformed: false, value }),
);

describe("readJsonObjectEntries", () => {
  test("yields every entry of one object, in order", async () => {
    expect(await readAll(chunksOf(FEED))).toEqual(EXPECTED);
  });

  test("a record split across chunk boundaries, at every possible point", async () => {
    const bytes = encoder.encode(FEED);
    for (let cut = 1; cut < bytes.length; cut += 1) {
      const entries = await readAll(chunksOf(bytes.slice(0, cut), bytes.slice(cut)));
      expect(entries).toEqual(EXPECTED);
    }
  });

  test("one byte at a time, splitting multi-byte characters too", async () => {
    const bytes = encoder.encode(FEED);
    const single = [...bytes].map((b) => Uint8Array.of(b));
    expect(await readAll(chunksOf(...single))).toEqual(EXPECTED);
  });

  test("a malformed record mid-stream is reported, and the next ones still read", async () => {
    // Not valid JSON, but its brackets balance, so the reader finds its end.
    const text = '{"a": {"id": "a"}, "b": {"id": tru, "x": [1,]}, "c": {"id": "c"}}';
    expect(await readAll(chunksOf(text.slice(0, 25), text.slice(25)))).toEqual([
      { key: "a", malformed: false, value: { id: "a" } },
      { key: "b", malformed: true },
      { key: "c", malformed: false, value: { id: "c" } },
    ]);
  });

  test("a record whose brackets do not balance swallows the rest, so the stream fails", async () => {
    const error = await errorOf(readAll(chunksOf('{"a": {"x": [1}, "b": {"id": "b"}}')));
    expect(error.message).toBe("The feed ended before its closing '}'");
  });

  test("a truncated stream fails after yielding the complete entries", async () => {
    const seen: string[] = [];
    const error = await errorOf(
      (async () => {
        for await (const entry of readJsonObjectEntries(
          chunksOf('{"a": {"id": "a"}, "b": {"id": "b", "tit'),
          { maxEntryCharacters: 1000 },
        )) {
          seen.push(entry.key);
        }
      })(),
    );
    expect(seen).toEqual(["a"]);
    expect(error.message).toBe("The feed ended before its closing '}'");
    // Cut right after a comma, and right after the opening brace.
    expect((await errorOf(readAll(chunksOf('{"a": 1,')))).message).toContain("ended");
    expect((await errorOf(readAll(chunksOf("{")))).message).toContain("ended");
  });

  test("an empty object, a BOM and surrounding whitespace are fine", async () => {
    expect(await readAll(chunksOf("  {  }  \n"))).toEqual([]);
    expect(await readAll(chunksOf('\uFEFF{"a":1}'))).toEqual([
      { key: "a", malformed: false, value: 1 },
    ]);
  });

  test("anything but one object fails", async () => {
    const cases: [string, string][] = [
      ["", "The feed is empty"],
      ["[1, 2]", "The feed is not a JSON object"],
      ['{"a": 1} {"b": 2}', "The feed has data after its closing '}'"],
      ['{"a": 1,}', "Expected a key in the feed object"],
      ["{a: 1}", "Expected a key in the feed object"],
      ['{"a" 1}', "Expected ':' after a key in the feed object"],
      ['{"a": {} {}}', "Expected ',' or '}' after an entry in the feed object"],
      ['{"a": 1]', "Unexpected ']' in the feed object"],
      ['{"a\\x": 1}', "A key in the feed object is not a valid string"],
    ];
    for (const [text, message] of cases) {
      expect((await errorOf(readAll(chunksOf(text)))).message).toBe(message);
    }
  });

  test("an entry longer than the limit fails, even spread over many chunks", async () => {
    const long = `{"a": "${"x".repeat(50)}"}`;
    const parts = long.match(/.{1,7}/g) ?? [];
    expect((await errorOf(readAll(chunksOf(...parts), 20))).message).toBe(
      "An entry is longer than 20 characters",
    );
    expect((await errorOf(readAll(chunksOf(`{"${"k".repeat(30)}": 1}`), 20))).message).toBe(
      "An entry is longer than 20 characters",
    );
    expect(await readAll(chunksOf('{"a": "short"}'), 20)).toHaveLength(1);
  });
});
