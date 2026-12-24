import { expect, test } from "bun:test";
import { pickChangedBatch } from "./pick-changed-batch.ts";

const at = (day: number) => new Date(Date.UTC(2026, 11, day));
const docs = [
  { id: "c", day: 3 },
  { id: "a", day: 1 },
  { id: "b1", day: 2 },
  { id: "b2", day: 2 },
  { id: "d", day: 4 },
];
const updated = (d: { day: number }) => at(d.day);
const ids = (r: { picked: { id: string }[] }) => r.picked.map((d) => d.id);

test("takes documents updated after the cursor, oldest first", () => {
  const result = pickChangedBatch(docs, updated, at(1), {
    max: 10,
    includeSince: false,
    now: at(30),
  });
  expect(ids(result)).toEqual(["b1", "b2", "c", "d"]);
  expect(result.newest).toEqual(at(4));
});

test("never splits a group sharing one update time", () => {
  const result = pickChangedBatch(docs, updated, at(1), {
    max: 1,
    includeSince: false,
    now: at(30),
  });
  expect(ids(result)).toEqual(["b1", "b2"]);
  expect(result.newest).toEqual(at(2));
});

test("re-reads the group at the cursor without counting it, so every Sync moves on", () => {
  const result = pickChangedBatch(docs, updated, at(2), {
    max: 1,
    includeSince: true,
    now: at(30),
  });
  expect(ids(result)).toEqual(["b1", "b2", "c"]);
  expect(result.newest).toEqual(at(3));
});

test("keeps the cursor when nothing changed", () => {
  const result = pickChangedBatch(docs, updated, at(4), {
    max: 5,
    includeSince: false,
    now: at(30),
  });
  expect(result.picked).toEqual([]);
  expect(result.newest).toEqual(at(4));
});

test("never moves the cursor past now, so a future date cannot freeze the Source", () => {
  const result = pickChangedBatch(docs, updated, at(1), {
    max: 10,
    includeSince: false,
    now: at(3),
  });
  expect(ids(result)).toEqual(["b1", "b2", "c", "d"]);
  expect(result.newest).toEqual(at(3));
});
