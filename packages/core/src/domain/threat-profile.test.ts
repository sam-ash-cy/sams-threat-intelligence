import { expect, test } from "bun:test";
import {
  cleanThreatName,
  cutText,
  MAX_THREAT_DESCRIPTION_CHARACTERS,
  otherThreatNames,
  plainThreatDescription,
} from "./threat-profile.ts";

test("keeps https Markdown links, drops other links' targets, citations, tags and control characters", () => {
  expect(
    plainThreatDescription(
      "[APT28](https://attack.mitre.org/groups/G0007) uses [x](javascript:void) and <code>cmd</code>.(Citation: FireEye APT28)\u0000\n\n\n\nNext  paragraph.",
    ),
  ).toBe("[APT28](https://attack.mitre.org/groups/G0007) uses x and cmd.\n\nNext paragraph.");
  expect(plainThreatDescription("[a](http://example.com) b")).toBe("a b");
});

test("other names leave out the profile's own name and repeats, case ignored", () => {
  expect(otherThreatNames("APT28", ["APT28", "Fancy Bear", " fancy bear ", "", "Sofacy"])).toEqual([
    "Fancy Bear",
    "Sofacy",
  ]);
});

test("names lose NULs, control characters and lone surrogates, so one odd name never fails a Sync", () => {
  expect(cleanThreatName("Bad\u0000 \tName\uD800")).toBe("Bad Name\uFFFD");
  expect(cleanThreatName("x".repeat(300)).length).toBe(200);
});

test("text is cut by UTF-16 units, the unit the record schemas count, never inside a surrogate pair", () => {
  const astral = "😀".repeat(5000);
  const description = plainThreatDescription(astral);
  expect(description.length).toBeLessThanOrEqual(MAX_THREAT_DESCRIPTION_CHARACTERS);
  expect(description.isWellFormed()).toBe(true);
  expect(cutText("ab😀", 3)).toBe("ab…");
  expect(cutText("abc", 3)).toBe("abc");
});
