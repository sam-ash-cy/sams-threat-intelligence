import { expect, test } from "bun:test";
import { JsonStreamError } from "../wordfence/read-json-object-entries.ts";
import { type JsonArrayItem, readJsonArrayItems } from "./read-json-array-items.ts";

async function* chunksOf(text: string, size: number) {
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += size) yield bytes.slice(i, i + size);
}

async function readAll(text: string, size = 3, maxItemCharacters = 1000) {
  const items: JsonArrayItem[] = [];
  for await (const item of readJsonArrayItems(chunksOf(text, size), {
    arrayKey: "objects",
    maxItemCharacters,
  })) {
    items.push(item);
  }
  return items;
}

const bundle =
  '{"type": "bundle", "note": "objects", "other": [{"x": 1}], "objects": [ {"id": "a", "s": "]}\\"é"}, [1], 7, {"id": "b", "n": {"deep": [1, {"x": 2}]}} ], "spec_version": "2.1"}';

test("yields each item of the named array, across any chunk boundary, multibyte characters included", async () => {
  for (const size of [1, 2, 5, 64, 4096]) {
    expect(await readAll(bundle, size)).toEqual([
      { malformed: false, value: { id: "a", s: ']}"é' } },
      { malformed: false, value: [1] },
      { malformed: false, value: { id: "b", n: { deep: [1, { x: 2 }] } } },
    ]);
  }
});

test("an item that is not valid JSON is yielded as malformed, and reading goes on", async () => {
  expect(await readAll('{"objects": [{"a": tru}, {"b": 1}]}')).toEqual([
    { malformed: true },
    { malformed: false, value: { b: 1 } },
  ]);
});

test("refuses a document that is not an object, has no array, ends early or has an oversized item", async () => {
  for (const text of [
    '[{"a": 1}]',
    '{"other": [{"a": 1}]}',
    '{"objects": [{"a": 1}',
    '{"objects": []} {}',
  ]) {
    expect(readAll(text)).rejects.toBeInstanceOf(JsonStreamError);
  }
  expect(readAll(`{"objects": [{"a": "${"x".repeat(50)}"}]}`, 4, 20)).rejects.toThrow(
    "longer than the limit",
  );
});
