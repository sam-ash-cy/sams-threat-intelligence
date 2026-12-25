import { expect, test } from "bun:test";

// `Bun.sql` encodes a parameter cast straight to jsonb as a JSON string, so `@>` on it matches
// nothing on a Postgres server while PGlite tests pass. Through text, both send plain JSON.
test("every JSON parameter is cast to jsonb through text", async () => {
  const straight: string[] = [];
  for await (const path of new Bun.Glob("**/*.ts").scan({ cwd: import.meta.dir })) {
    const text = await Bun.file(`${import.meta.dir}/${path}`).text();
    for (const [n, line] of text.split("\n").entries())
      if (line.includes(`}${"::"}jsonb`)) straight.push(`${path}:${n + 1}`);
  }
  expect(straight).toEqual([]);
});
