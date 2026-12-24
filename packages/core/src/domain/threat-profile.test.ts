import { expect, test } from "bun:test";
import { otherThreatNames, plainThreatDescription } from "./threat-profile.ts";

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
