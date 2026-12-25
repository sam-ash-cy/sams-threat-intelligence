import { expect, test } from "bun:test";
import { decodePageCursor, encodePageCursor } from "./page-cursor.ts";

test("a cursor survives the round trip, with or without a published date", () => {
  for (const cursor of [
    { publishedAt: new Date("2026-12-19T12:34:56.789Z"), id: 42 },
    { publishedAt: null, id: 1 },
    { publishedAt: null, id: 7, score: 9.8 },
    { publishedAt: null, id: 8, score: null },
  ]) {
    const text = encodePageCursor(cursor);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodePageCursor(text)).toEqual(cursor);
  }
});

test("anything we did not make is refused", () => {
  for (const text of [
    "",
    "%%%",
    btoa("not json"),
    btoa('{"p":null,"i":-1}'),
    btoa('{"p":null,"i":3000000000}'),
    btoa("[]"),
  ]) {
    expect(decodePageCursor(text)).toBeNull();
  }
});
