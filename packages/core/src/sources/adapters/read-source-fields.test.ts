import { describe, expect, test } from "bun:test";
import { cweIdsIn, englishText, parseSourceDate } from "./read-source-fields.ts";

describe("parseSourceDate", () => {
  test("reads times with no zone as UTC", () => {
    expect(parseSourceDate("2026-12-09 14:05:09")?.toISOString()).toBe("2026-12-09T14:05:09.000Z");
    expect(parseSourceDate("2024-06-09T20:15:49.433")?.toISOString()).toBe(
      "2024-06-09T20:15:49.433Z",
    );
  });

  test("keeps a zone that is given", () => {
    expect(parseSourceDate("2026-12-09T14:05:09+02:00")?.toISOString()).toBe(
      "2026-12-09T12:05:09.000Z",
    );
    expect(parseSourceDate("2024-06-12")?.toISOString()).toBe("2024-06-12T00:00:00.000Z");
  });

  test("gives null for missing or unreadable dates", () => {
    expect(parseSourceDate(null)).toBeNull();
    expect(parseSourceDate(undefined)).toBeNull();
    expect(parseSourceDate("")).toBeNull();
    expect(parseSourceDate("not a date")).toBeNull();
  });
});

describe("englishText", () => {
  test("picks the first English entry", () => {
    expect(
      englishText([
        { lang: "es", value: "hola" },
        { lang: "en-US", value: "hello" },
      ]),
    ).toBe("hello");
    expect(englishText([{ lang: "es", value: "hola" }])).toBeNull();
    expect(englishText(undefined)).toBeNull();
  });
});

describe("cweIdsIn", () => {
  test("keeps CWE IDs once in canonical case and drops NVD's placeholders", () => {
    expect(
      cweIdsIn(["CWE-79", "cwe-79", " CWE-89 ", "NVD-CWE-Other", "NVD-CWE-noinfo", "CWE-x", null]),
    ).toEqual(["CWE-79", "CWE-89"]);
  });
});
