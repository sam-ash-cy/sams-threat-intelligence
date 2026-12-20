import { expect, test } from "bun:test";
import { readTextLines, TextLineError } from "./read-text-lines.ts";

async function* chunksOf(bytes: Uint8Array, size: number) {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

async function linesOf(chunks: AsyncIterable<Uint8Array>, max = 100): Promise<string[]> {
  const out: string[] = [];
  for await (const line of readTextLines(chunks, max)) out.push(line);
  return out;
}

test("reads lines split at every byte, CRLF and a last line without an ending", async () => {
  const bytes = new TextEncoder().encode("a,1\r\nbé,2\n\nc,3");
  for (const size of [1, 2, 3, 100]) {
    expect(await linesOf(chunksOf(bytes, size))).toEqual(["a,1", "bé,2", "", "c,3"]);
  }
});

test("stops reading when the caller stops", async () => {
  let read = 0;
  async function* counted() {
    for (const piece of ["a\n", "b\n", "c\n"]) {
      read += 1;
      yield new TextEncoder().encode(piece);
    }
  }
  for await (const line of readTextLines(counted(), 10)) if (line === "a") break;
  expect(read).toBe(1);
});

test("a line over the limit, finished or not, and text that is not UTF-8 throw", async () => {
  const encode = (text: string) => chunksOf(new TextEncoder().encode(text), 4);
  await expect(linesOf(encode("ok\ntoo-long-line\n"), 5)).rejects.toThrow(TextLineError);
  await expect(linesOf(encode("toolongwithoutend"), 5)).rejects.toThrow(TextLineError);
  await expect(linesOf(chunksOf(new Uint8Array([0x61, 0xff, 0x0a]), 1))).rejects.toThrow(
    TextLineError,
  );
});
